import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { summarize } from '../../domain/carbMath';
import { diaryAnswer } from '../../domain/diaryAnswer';
import { readingNear } from '../../domain/glucoseCurve';
import { blockerOf, changePlate, EMPTY_PLATE, mealFromDraft, plateList, type PlateDraft } from '../../domain/plateDraft';
import { safetyFirst } from '../../domain/talk';
import type { Meal } from '../../domain/types';
import { newId, useAudience, useStore, type Audience } from '../../store/store';
import { Button } from '../../ui/Button';
import { ltr } from '../../ui/bidi';
import { Rise } from '../../ui/motion';
import { Text } from '../../ui/Text';
import { useColors, useWide } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { LowAlert } from '../dose/LowAlert';
import { mealTitle } from '../meal/mealView';
import { recognizeErrorText, recognizeMeal, talkAboutMeal } from '../recognize/recognize';
import { Composer } from './Composer';
import { PlateCard } from './PlateCard';
import { changeText, lookupText, totalText } from './replies';

export interface TalkStart {
  photo?: { keep: string; send: string };
  text: string;
}
interface Msg {
  id: string;
  me?: boolean;
  text: string;
  low?: { mgdl: number | null };
  /** Foods that were only asked about. */
  offer?: PlateDraft;
  /** The plate before this change. */
  undo?: PlateDraft;
  retry?: TalkStart;
}

const ABOUT_ME = 'אפשר לכתוב מה אכלתם, לתקן מאכל או כמות, או לשאול כמה פחמימות יש במאכל או ביומן.';

/** A meal, built by talking about it: the plate on top, the conversation under it, the total and one button at the bottom. */
export function MealTalk({ start, pickPhoto, onSaved, onEdit, onClose }: {
  start: TalkStart;
  pickPhoto: () => Promise<{ keep: string; send: string } | null>;
  onSaved: (m: Meal) => void;
  onEdit: (d: PlateDraft, photo?: string) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const { state, saveMeal } = useStore();
  const audience = useAudience();
  const isKid = audience === 'child' || state.profile?.role === 'kid';
  const [draft, setDraft] = useState<PlateDraft>(EMPTY_PLATE);
  const [photo, setPhoto] = useState<string | undefined>();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState<'photo' | 'text' | null>(null);
  const [low, setLow] = useState<number | null>(null);
  const asked = useRef('');
  const run = useRef<AbortController | null>(null);
  const current = useRef<TalkStart>(start);
  const scroll = useRef<ScrollViewInstance>(null);

  const say = (m: Omit<Msg, 'id'>) => setMsgs((xs) => [...xs, { ...m, id: newId() }]);
  const change = (next: PlateDraft, text: string, question: string) => {
    setDraft(next);
    say({ text, undo: draft });
    asked.current = question;
    if (question) say({ text: question });
  };

  const send = async (input: TalkStart) => {
    const { photo: shot, text } = input;
    if (text) say({ me: true, text });
    const safety = safetyFirst(text);
    if (safety?.kind === 'low') {
      if (safety.mgdl != null) setLow(safety.mgdl);
      say({ text: safety.mgdl == null ? 'אם יודעים את הערך, כותבים אותו. למשל: סוכר 62.' : 'רשמתי את הערך לארוחה הזו. ממשיכים אחרי שהסוכר עולה.', low: { mgdl: safety.mgdl } });
      if (!shot) return;
    } else if (safety && !shot) {
      say({ text: aboutInsulin(audience) });
      return;
    }
    if (safety?.kind === 'insulin') say({ text: aboutInsulin(audience) });
    const ctl = new AbortController();
    run.current = ctl;
    current.current = input;
    setBusy(shot ? 'photo' : 'text');
    try {
      if (shot) {
        if (!photo) setPhoto(shot.keep);
        const r = await recognizeMeal(shot.send, safety ? '' : text, ctl.signal);
        if (ctl.signal.aborted) return;
        if (!r.items.length && !r.unmatched.length) say({ text: 'לא זיהיתי אוכל בתמונה. אפשר לצלם שוב, או לכתוב מה יש בצלחת.' });
        else {
          const next = changePlate(draft, [], r);
          change(next, draft.items.length || draft.unmatched.length ? changeText(draft, next, [], r) : firstText(next), r.question);
        }
      } else {
        const { answer, foods } = await talkAboutMeal({ text, plate: plateList(draft, (i) => (i.seenAs ? `${i.seenAs} (${i.nameHe})` : i.nameHe)), asked: asked.current }, ctl.signal);
        if (ctl.signal.aborted) return;
        if (answer.intent === 'edit') {
          const next = changePlate(draft, answer.changes, { ...foods, title: answer.title });
          change(next, changeText(draft, next, answer.changes, foods), answer.question);
        } else if (answer.intent === 'lookup') say({ text: lookupText(foods), offer: foods.items.length ? { title: '', items: foods.items, unmatched: [] } : undefined });
        else if (answer.intent === 'diary') say({ text: diaryAnswer(answer.diary, state.meals, new Date(), mealTitle) });
        else if (answer.intent === 'insulin') say({ text: aboutInsulin(audience) });
        else if (answer.intent === 'low') say({ text: 'אם יודעים את הערך, כותבים אותו. למשל: סוכר 62.', low: { mgdl: null } });
        else say({ text: ABOUT_ME });
      }
    } catch (e) {
      if (!ctl.signal.aborted) say({ text: recognizeErrorText(e instanceof Error ? e.message : ''), retry: input });
    } finally {
      if (run.current === ctl) {
        run.current = null;
        setBusy(null);
      }
    }
  };

  const began = useRef(false);
  useEffect(() => {
    if (began.current) return;
    began.current = true;
    void send(start);
  });
  useEffect(() => () => run.current?.abort(), []);
  useEffect(() => {
    if (msgs.length > 1) setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60);
  }, [msgs.length]);

  const blocker = blockerOf(draft, isKid);
  const save = () => {
    if (blocker) return onEdit(draft, photo);
    const now = new Date();
    const meal = mealFromDraft(draft, isKid, { now, photoUri: photo, bgBefore: low ?? readingNear(state.readings, now)?.mgdl ?? null });
    saveMeal(meal);
    onSaved(meal);
  };
  const s = summarize(draft.items);
  const last = msgs[msgs.length - 1];
  const lastChange = [...msgs].reverse().find((m) => m.undo)?.id;

  const talk = (
    <View style={{ gap: space.md, flex: wide ? 1 : undefined }}>
      {msgs.map((m) => (
        <Rise key={m.id} style={{ gap: space.xs, alignItems: m.me ? 'flex-end' : 'stretch' }}>
          {m.low ? <LowAlert mgdl={m.low.mgdl} unit={state.settings!.glucoseUnit} /> : null}
          <View style={m.me ? [styles.mine, { backgroundColor: c.action }] : styles.theirs} accessibilityLiveRegion={m === last ? 'polite' : undefined}>
            <Text style={m.me ? { color: c.onAction } : { lineHeight: 25 }}>{m.text}</Text>
          </View>
          {m.offer && !busy ? <Button kind="plain" label="להוסיף לארוחה" onPress={() => {
            const add = m.offer!;
            const next = changePlate(draft, [], add);
            setMsgs((xs) => xs.map((x) => (x.id === m.id ? { ...x, offer: undefined } : x)));
            change(next, changeText(draft, next, [], add), '');
          }} /> : null}
          {m.undo && m.id === lastChange && !busy && (m.undo.items.length || m.undo.unmatched.length) ? <Button kind="plain" label="ביטול השינוי" onPress={() => {
            const back = m.undo!;
            setDraft(back);
            asked.current = '';
            setMsgs((xs) => [...xs.map((x) => (x.id === m.id ? { ...x, undo: undefined } : x)), { id: newId(), text: `החזרתי את הצלחת כמו שהייתה. ${totalText(back)}.` }]);
          }} /> : null}
          {m.retry && m === last && !busy ? <Button kind="plain" label="לנסות שוב" onPress={() => { const r = m.retry!; setMsgs((xs) => xs.filter((x) => x.id !== m.id && !(x.me && x.text === r.text && x.id === xs[xs.length - 2]?.id))); void send(r); }} /> : null}
        </Rise>
      ))}
      {busy ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }} accessibilityLiveRegion="polite">
          <Text tone="secondary" style={{ flex: 1 }}>{busy === 'photo' ? 'בודקים מה בצלחת וכמה. זה יכול לקחת עד שתי דקות.' : 'רגע, בודקים.'}</Text>
          <Button kind="plain" label="עצירה" onPress={() => { run.current?.abort(); run.current = null; setBusy(null); say({ text: 'עצרתי.', retry: current.current }); }} />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + (wide ? 92 : space.lg), paddingBottom: space.xl, paddingHorizontal: space.lg }}>
        <View style={{ width: '100%', maxWidth: wide ? 1040 : 680, alignSelf: 'center', gap: space.lg }}>
          <View style={styles.head}>
            <Text variant="title" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={1}>{draft.title || 'ארוחה חדשה'}</Text>
            <Button kind="plain" label="ביטול" onPress={onClose} />
          </View>
          <View style={wide ? { flexDirection: 'row', gap: space.xxl, alignItems: 'flex-start' } : { gap: space.xl }}>
            <View style={wide ? { width: 460 } : null}>
              <PlateCard draft={draft} photo={photo} looking={busy === 'photo'} locked={!!busy} onChange={setDraft} onEdit={() => onEdit(draft, photo)} />
            </View>
            {talk}
          </View>
        </View>
      </ScrollView>
      <View style={[styles.foot, { backgroundColor: c.bg, borderTopColor: c.surfaceAlt, paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <View style={{ width: '100%', maxWidth: wide ? 1040 : 680, alignSelf: 'center', gap: space.md }}>
          <Composer busy={!!busy} placeholder={draft.items.length ? 'מה לתקן או להוסיף?' : 'מה אוכלים?'} onSend={(text) => send({ text })}
            onPhoto={async (text) => { const shot = await pickPhoto(); if (shot || text) await send({ photo: shot ?? undefined, text }); }} />
          {draft.items.length || draft.unmatched.length ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
              <View style={{ flex: 1 }}>
                <Text variant="headline" numeric>{Math.round(s.total)} גרם פחמימות</Text>
                {Math.round(s.low) !== Math.round(s.high) ? <Text variant="footnote" tone="secondary" numeric>טווח {ltr(`${Math.round(s.low)}–${Math.round(s.high)}`)}</Text> : null}
              </View>
              <Button label={blocker ? 'בדיקה ושמירה' : 'שמירה'} disabled={!!busy} onPress={save} />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function firstText(d: PlateDraft): string {
  const missing = d.unmatched.length ? ' יש מאכל שלא נמצא במאגר, ולא ספרתי אותו.' : '';
  return `בצלחת יש ${totalText(d)}, לפי התמונה.${missing} משהו לא מדויק? כותבים לי מה לתקן.`;
}

function aboutInsulin(audience: Audience): string {
  return audience === 'care' ? 'על אינסולין אני לא עונה. שומרים את הארוחה, ומי שמאשר כמויות רואה אותה.' : audience === 'child'
    ? 'על אינסולין אני לא עונה. שומרים את הארוחה, והמבוגר שלך מאשר כמה.'
    : 'על אינסולין אני לא עונה בשיחה. שומרים את הארוחה, ואז קובעים את הכמות במסך של הארוחה.';
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  mine: { maxWidth: '84%', borderRadius: radius.lg, borderBottomLeftRadius: 6, paddingHorizontal: 16, paddingVertical: 10 },
  theirs: { maxWidth: 560, paddingHorizontal: space.xs },
  foot: { borderTopWidth: 1, paddingTop: space.md, paddingHorizontal: space.lg },
});

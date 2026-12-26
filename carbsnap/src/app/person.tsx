import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { problemText, rpc } from '../cloud/api';
import type { Member } from '../cloud/rows';
import { isPatientPhone, PERMISSION_HE, presetHe } from '../domain/access';
import { AccessForm, type AccessChoice } from '../features/family/AccessForm';
import { personName, seenText, untilText } from '../features/family/names';
import { useWhose } from '../features/family/People';
import { useAudience, useCan, useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Row, Screen, Section } from '../ui/Layout';
import { Segmented } from '../ui/Segmented';
import { Text } from '../ui/Text';
import { space } from '../ui/tokens';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** One person's access: what they can do, since when, and for those who manage it, changing or ending it. */
export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = useStore();
  const m = state.members.find((x) => x.grant_id === id);
  if (!m || !state.link) return <Screen title="הגישה הזו הסתיימה"><Button large label="חזרה" onPress={back} /></Screen>;
  return <Person key={m.grant_id} m={m} />;
}

function Person({ m }: { m: Member }) {
  const { state, refresh, closeDiary } = useStore();
  const can = useCan();
  const child = useAudience() === 'child';
  const whose = useWhose();
  const link = state.link!;
  const me = m.user_id === link.userId;
  const manages = can('access.manage') && !me;
  const editable = manages && (m.preset === 'caregiver' || m.preset === 'viewer');
  // Only whoever opened the diary can end another parent's access. Whoever opened it can't leave it, only delete it.
  const canEnd = me ? !link.owner && !child : manages && (link.owner || (m.preset !== 'parent' && m.preset !== 'self'));
  const [choice, setChoice] = useState<AccessChoice | null>(null);
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setSaved(false);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(problemText(e));
    }
    setBusy(false);
  };
  const change = (preset: Member['preset'], v: Pick<AccessChoice, 'permissions' | 'until'> | null) => run(async () => {
    await rpc('change_access', { p_grant: m.grant_id, p_preset: preset, p_permissions: v?.permissions ?? null, p_until: v?.until ?? null });
    await refresh();
    setSaved(true);
  });
  const end = () => run(async () => {
    await rpc('revoke_access', { p_grant: m.grant_id });
    if (me) {
      await closeDiary();
      return setTimeout(() => router.dismissTo('/'), 0) as unknown as void;
    }
    await refresh();
    back();
  });

  return (
    <Screen title={personName(m, whose)} trailing={<Button kind="plain" icon="back" label="חזרה" onPress={back} />}>
      <Text tone="secondary" numeric>{[me ? 'הטלפון הזה' : presetHe(m.preset, whose.kind), untilText(m.until), seenText(m.seen_at, new Date())].filter(Boolean).join('. ')}</Text>

      {editable ? <AccessForm initial={m.permissions} until={m.until} onChange={(v) => { setChoice(v); setSaved(false); }} /> : (
        <Section heading="מה אפשר לעשות">
          <View style={{ gap: space.sm }}>
            {m.permissions.filter((p) => p !== 'alerts.receive').map((p) => <Text key={p}>{PERMISSION_HE[p]}</Text>)}
          </View>
        </Section>
      )}
      {manages && isPatientPhone(m.preset) ? (
        <View style={{ gap: space.sm }}>
          <Segmented value={m.preset as 'child' | 'teen'} onChange={(p) => { if (p !== m.preset && !busy) change(p, null); }} options={[{ value: 'child', label: 'ילד/ה' }, { value: 'teen', label: 'נער/ה' }]} />
          <Text variant="footnote" tone="secondary">נער/ה רואים גם את ההגדרות הרפואיות ויכולים להוריד דוח. את הכמות מאשר מבוגר בשני המקרים.</Text>
        </View>
      ) : null}

      {problem ? <Text tone="low" accessibilityLiveRegion="polite">{problem}</Text> : null}
      {saved ? <Text tone="inRange" accessibilityLiveRegion="polite">הגישה עודכנה.</Text> : null}
      {editable ? <Button large label="שמירת השינוי" disabled={busy || !choice?.ready} onPress={() => change(m.preset, choice)} /> : null}

      {!canEnd ? null : ending ? (
        <View style={{ gap: space.md }}>
          <Text>{me ? 'לצאת מהיומן? הוא ייעלם מהטלפון הזה. כדי לחזור צריך קוד חדש.' : 'לסיים את הגישה? היומן ייעלם מהטלפון שלהם ברגע שיתחבר לרשת, ויישאר אצל כל השאר.'}</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            <Button label={me ? 'יציאה' : 'סיום הגישה'} disabled={busy} onPress={end} />
            <Button kind="secondary" label="ביטול" onPress={() => setEnding(false)} />
          </Row>
        </View>
      ) : <Button kind="secondary" large label={me ? 'יציאה מהיומן' : 'סיום הגישה'} onPress={() => setEnding(true)} />}
    </Screen>
  );
}

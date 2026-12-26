import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { problemText, rpc } from '../cloud/api';
import { isPatientPhone, PRESET_PERMISSIONS, type Preset } from '../domain/access';
import { AccessForm, type AccessChoice } from '../features/family/AccessForm';
import { useWhose } from '../features/family/People';
import { profileName } from '../features/family/ProfileSwitch';
import { useCan, useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Chip, Choice } from '../ui/Field';
import { Row, Screen, Section } from '../ui/Layout';
import { Text } from '../ui/Text';
import { useColors } from '../ui/theme';
import { radius, space } from '../ui/tokens';

type Who = Exclude<Preset, 'self'>;
interface Code { code: string; expires_at: string; preset: Who; before: string[] }
const back = () => (router.canGoBack() ? router.back() : router.replace('/family'));

function CodeCard({ code }: { code: Code }) {
  const c = useColors();
  const { state, refresh } = useStore();
  const [, tick] = useState(0);
  const joined = state.members.some((m) => !code.before.includes(m.grant_id));
  const left = Math.max(0, Math.round((new Date(code.expires_at).getTime() - Date.now()) / 1000));
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    const r = setInterval(refresh, 4000);
    return () => {
      clearInterval(t);
      clearInterval(r);
    };
  }, [refresh]);
  const site = Platform.OS === 'web' ? window.location.host : 'CarbSnap';
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.xl, padding: space.xl, paddingVertical: 36, gap: space.lg }}>
      {joined ? (
        <>
          <Text variant="title" align="center" accessibilityLiveRegion="polite">הטלפון מחובר</Text>
          <Text tone="secondary" align="center">{isPatientPhone(code.preset) ? 'מעכשיו כל ארוחה שמצולמת בו מגיעה לכאן.' : 'אפשר לשנות או לסיים את הגישה בלשונית משפחה, בכל רגע.'}</Text>
          <Button large label="סיום" onPress={back} />
        </>
      ) : left === 0 ? (
        <>
          <Text variant="title2" align="center">פג תוקפו של הקוד</Text>
          <Button kind="secondary" large label="סגירה" onPress={back} />
        </>
      ) : (
        <>
          <Text variant="headline" align="center">בטלפון השני פותחים את {site} ובוחרים "יש לי קוד"</Text>
          <Text variant="hero" align="center" numeric selectable accessibilityLabel={`הקוד: ${code.code.split('').join(' ')}`} style={{ writingDirection: 'ltr', letterSpacing: 2, fontSize: 38 }}>
            {code.code.slice(0, 4)} {code.code.slice(4)}
          </Text>
          <Text tone="secondary" align="center" numeric>לשימוש אחד. תקף עוד {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} דקות</Text>
        </>
      )}
    </View>
  );
}

/** Who is it for, what may they do, for which children, and until when. Then one code. */
export default function Invite() {
  const { state } = useStore();
  const can = useCan();
  const whose = useWhose();
  const link = state.link;
  const [who, setWho] = useState<Who | null>(null);
  const [choice, setChoice] = useState<AccessChoice | null>(null);
  const [children, setChildren] = useState<string[]>(link ? [link.patientId] : []);
  const [code, setCode] = useState<Code | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!link || !can('access.manage')) return <Redirect href="/" />;

  const pick = (p: Who) => {
    setWho(p);
    setChoice({ permissions: PRESET_PERMISSIONS[p], until: null, ready: true });
    if (isPatientPhone(p)) setChildren([link.patientId]);
  };
  const limited = who === 'caregiver' || who === 'viewer';
  // Every other diary this person manages can go into the same code.
  const mine = state.profiles.filter((p) => p.preset === 'parent' || p.preset === 'self');
  const create = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const r = await rpc<{ code: string; expires_at: string }>('create_invite', { p_patients: children, p_preset: who, p_permissions: limited ? choice!.permissions : null, p_until: limited ? choice!.until : null });
      setCode({ ...r, preset: who!, before: state.members.map((m) => m.grant_id) });
    } catch (e) {
      setProblem(problemText(e));
    }
    setBusy(false);
  };
  const cancel = <Button kind="plain" label={code ? 'סגירה' : 'ביטול'} onPress={back} />;
  if (code) return <Screen key="code" title="הקוד מוכן" trailing={cancel}><CodeCard code={code} /></Screen>;

  const choices: [Who, string, string][] = whose.kind === 'adult' ? [
    ['parent', 'אדם קרוב, גישה מלאה', 'רואה ומשנה הכול, כמוך.'],
    ['caregiver', 'מי שעוזר לי', 'רואה את היומן ומוסיף ארוחות.'],
    ['viewer', 'צפייה בלבד', 'ארוחות ופחמימות, בלי סוכר ובלי אינסולין.'],
  ] : [
    ['child', `הטלפון של ${whose.name}`, 'מצלם ארוחות, רואה כמות רק אחרי אישור.'],
    ['teen', `הטלפון של ${whose.name}, בגיל ההתבגרות`, 'גם רואה את ההגדרות הרפואיות ומוריד דוח.'],
    ['parent', 'הורה נוסף', 'רואה הכול, מאשר כמויות ומשנה הגדרות.'],
    ['caregiver', 'סבתא, גננת, בייביסיטר', 'רואה, מוסיף ארוחות ומסמן שהוזרק. את השאר בוחרים.'],
    ['viewer', 'צפייה בלבד', 'ארוחות ופחמימות, בלי סוכר ובלי אינסולין.'],
  ];
  return (
    <Screen key="who" title="למי הגישה?" trailing={cancel}>
      <View style={{ gap: space.md }} accessibilityRole="radiogroup">
        {choices.filter(([p]) => !who || p === who).map(([p, title, text]) => <Choice key={p} title={title} text={text} selected={who === p} onPress={() => pick(p)} />)}
        {who ? <Button kind="plain" label="לבחור מישהו אחר" onPress={() => setWho(null)} /> : null}
      </View>
      {who && !isPatientPhone(who) && mine.length > 1 ? (
        <Section heading="לאילו יומנים">
          <Row style={{ flexWrap: 'wrap' }}>
            {mine.map((p) => <Chip key={p.id} label={profileName(p)} selected={children.includes(p.id)} onPress={() => setChildren((xs) => (xs.includes(p.id) ? xs.filter((x) => x !== p.id) : [...xs, p.id]))} />)}
          </Row>
        </Section>
      ) : null}
      {limited ? <AccessForm key={who} initial={PRESET_PERMISSIONS[who]} until={null} onChange={setChoice} /> : null}
      {problem ? <Text tone="low" accessibilityLiveRegion="polite">{problem}</Text> : null}
      {who ? <Button large label={busy ? 'רגע…' : 'יצירת קוד'} disabled={busy || !choice?.ready || children.length === 0} onPress={create} /> : null}
    </Screen>
  );
}

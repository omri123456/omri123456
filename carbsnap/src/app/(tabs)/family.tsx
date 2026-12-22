import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { problemText, rpc } from '../../cloud/api';
import { cloud } from '../../cloud/client';
import type { LinkRole, Member } from '../../cloud/rows';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { useAudience, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Divider, Row, Screen, Section } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

interface Invite { code: string; expires_at: string; role: LinkRole; before: number }

function InviteCard({ invite, joined, onClose }: { invite: Invite; joined: boolean; onClose: () => void }) {
  const c = useColors();
  const { refresh } = useStore();
  const [, tick] = useState(0);
  const left = Math.max(0, Math.round((new Date(invite.expires_at).getTime() - Date.now()) / 1000));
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
          <Text tone="secondary" align="center">{invite.role === 'child' ? 'מעכשיו כל ארוחה שמצולמת בו מגיעה לכאן.' : 'מעכשיו רואים את אותו יומן, וגם הטלפון השני יכול לאשר.'}</Text>
          <Button large label="סיום" onPress={onClose} />
        </>
      ) : left === 0 ? (
        <>
          <Text variant="title2" align="center">פג תוקפו של הקוד</Text>
          <Button kind="secondary" large label="סגירה" onPress={onClose} />
        </>
      ) : (
        <>
          <Text variant="headline" align="center">בטלפון השני פותחים את {site} ובוחרים "יש לי קוד"</Text>
          <Text variant="hero" align="center" numeric selectable accessibilityLabel={`הקוד: ${invite.code.split('').join(' ')}`} style={{ writingDirection: 'ltr', letterSpacing: 2, fontSize: 38 }}>
            {invite.code.slice(0, 4)} {invite.code.slice(4)}
          </Text>
          <Text tone="secondary" align="center" numeric>לשימוש אחד. תקף עוד {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} דקות</Text>
          <Button kind="plain" center label="סגירה" onPress={onClose} />
        </>
      )}
    </View>
  );
}

export default function Family() {
  const { state, refresh } = useStore();
  const audience = useAudience();
  const { link, members } = state;
  const [invite, setInvite] = useState<Invite | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const child = state.profile?.displayName?.trim() || 'הילד/ה';

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(problemText(e));
    }
    setBusy(false);
  };
  const open = (role: LinkRole) => run(async () => {
    const r = await rpc<{ code: string; expires_at: string }>('create_invite', { p_patient: link!.patientId, p_role: role });
    setInvite({ ...r, role, before: members.length });
  });
  const remove = (m: Member) => run(async () => {
    await rpc('remove_member', { p_patient: link!.patientId, p_user: m.user_id });
    setRemoving(null);
    await refresh();
  });

  if (audience === 'child') return <Redirect href="/" />;
  if (!link) {
    return (
      <Screen title="משפחה">
        <DemoBanner />
        <Text variant="title2">
          {audience === 'adult' ? 'אפשר לשתף את היומן עם אדם קרוב.' : `${state.isDemo ? 'הילד מצלם' : `${child} מצלם/ת`} בטלפון אחד. מאשרים בטלפון אחר.`}
        </Text>
        <Text tone="secondary">
          {state.isDemo ? 'בדוגמה שני המסכים נמצאים במכשיר אחד, ועוברים ביניהם בלשונית היום. עם חשבון, כל אחד רואה את המסך שלו בטלפון שלו.'
            : cloud ? 'כדי לחבר עוד טלפון פותחים חשבון עם מייל, ואז מקבלים קוד לטלפון השני.'
              : 'הגרסה הזו לא מחוברת לשרת, ולכן שני המסכים נמצאים במכשיר הזה. עוברים ביניהם בלשונית היום.'}
        </Text>
        {cloud && !state.isDemo ? <Button large label="פתיחת חשבון" onPress={() => router.push('/account')} /> : null}
      </Screen>
    );
  }

  const describe = (m: Member) => {
    if (m.role === 'child') return { title: `הטלפון של ${child}`, text: 'מצלם, ומסמן שהוזרק' };
    const mine = m.user_id === link.userId;
    return { title: m.label || (mine ? 'הטלפון הזה' : m.role === 'self' ? child : 'הורה'), text: `${m.label && mine ? 'הטלפון הזה, ' : ''}רואה הכול ומאשר כמויות` };
  };
  const hasChild = members.some((m) => m.role === 'child');

  return (
    <Screen title="משפחה">
      {invite ? <InviteCard invite={invite} joined={members.length > invite.before} onClose={() => setInvite(null)} /> : (
        <View style={{ gap: space.md }}>
          {audience === 'parent' ? <Button large kind={hasChild ? 'secondary' : 'primary'} disabled={busy} label={hasChild ? 'חיבור טלפון נוסף של הילד/ה' : `חיבור הטלפון של ${child}`} onPress={() => open('child')} /> : null}
          <Button large kind="secondary" disabled={busy} label={audience === 'parent' ? 'הוספת הורה' : 'הוספת אדם קרוב'} onPress={() => open('guardian')} />
        </View>
      )}
      {problem ? <Text tone="low" accessibilityLiveRegion="polite">{problem}</Text> : null}
      <Section heading="מחוברים ליומן">
        {members.map((m, i) => {
          const d = describe(m);
          const canRemove = m.user_id !== link.userId && !(m.role !== 'child' && !link.owner);
          return (
            <View key={m.user_id}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="headline">{d.title}</Text>
                  <Text variant="subhead" tone="secondary">{d.text}</Text>
                </View>
                {canRemove && removing !== m.user_id ? <Button kind="plain" label="ניתוק" onPress={() => setRemoving(m.user_id)} /> : null}
              </Row>
              {removing === m.user_id ? (
                <View style={{ gap: space.md, paddingTop: space.md }}>
                  <Text>לנתק? היומן ייעלם מהטלפון שנותק, ויישאר אצל כל השאר.</Text>
                  <Row style={{ flexWrap: 'wrap' }}>
                    <Button label="ניתוק" disabled={busy} onPress={() => remove(m)} />
                    <Button kind="secondary" label="ביטול" onPress={() => setRemoving(null)} />
                  </Row>
                </View>
              ) : null}
            </View>
          );
        })}
      </Section>
      <Text variant="footnote" tone="secondary">עדיין אין התראות. כדי לראות ארוחה שמחכה, פותחים את האפליקציה.</Text>
    </Screen>
  );
}

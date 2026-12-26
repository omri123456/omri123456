import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { cloud } from '../../cloud/client';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { People, useWhose } from '../../features/family/People';
import { profileName } from '../../features/family/ProfileSwitch';
import { presetHe } from '../../domain/access';
import { useAudience, useCan, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Divider, Row, Screen, Section } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';

export default function Family() {
  const c = useColors();
  const { state, switchTo } = useStore();
  const audience = useAudience();
  const can = useCan();
  const whose = useWhose();
  const { link, profiles } = state;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (audience === 'child') return <Redirect href="/" />;
  if (!link) {
    return (
      <Screen title="משפחה">
        <DemoBanner />
        <Text variant="title2">
          {audience === 'adult' ? 'אפשר לשתף את היומן עם אדם קרוב.' : `${state.isDemo ? 'הילד מצלם' : `${whose.name} מצלם/ת`} בטלפון אחד. מאשרים בטלפון אחר.`}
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

  const manages = can('access.manage');
  const open = async (id: string) => {
    setBusy(true);
    setProblem(await switchTo(id));
    setBusy(false);
  };
  return (
    <Screen title="משפחה">
      {profiles.length > 1 ? (
        <Section heading="היומנים">
          {profiles.map((p, i) => {
            const on = p.id === link.patientId;
            return (
              <View key={p.id}>
                {i > 0 ? <Divider /> : null}
                <Pressable accessibilityRole="button" accessibilityState={{ selected: on, disabled: busy }} disabled={busy || on} onPress={() => open(p.id)} style={({ pressed }) => ({ minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
                  <Row>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="headline">{profileName(p)}</Text>
                      <Text variant="subhead" tone={p.low != null ? 'low' : 'secondary'}>{p.low != null ? 'סוכר נמוך עכשיו' : p.waiting ? 'ארוחה מחכה לאישור' : presetHe(p.preset, p.kind)}</Text>
                    </View>
                    {on ? <Icon name="check" size={20} color={c.actionText} /> : <Text tone="action">פתיחה</Text>}
                  </Row>
                </Pressable>
              </View>
            );
          })}
        </Section>
      ) : null}
      {problem ? <Text tone="low" accessibilityLiveRegion="polite">{problem}</Text> : null}

      <People heading={audience === 'adult' ? 'מי רואה את היומן שלי' : `מי רואה את היומן של ${whose.name}`} />
      {manages ? <Button large label="הזמנת אדם או טלפון" onPress={() => router.push('/invite')} /> : null}

      <View>
        {manages ? <Button kind="plain" label="היסטוריית השינויים" onPress={() => router.push('/people')} /> : null}
        {link.preset === 'parent' || link.preset === 'self' ? <Button kind="plain" label="הוספת ילד או ילדה" onPress={() => router.push('/add-child')} /> : null}
        <Button kind="plain" label="יש לי קוד ליומן נוסף" onPress={() => router.push('/join')} />
      </View>
      <Text variant="footnote" tone="secondary">עדיין אין התראות. כדי לראות ארוחה שמחכה, פותחים את האפליקציה.</Text>
    </Screen>
  );
}

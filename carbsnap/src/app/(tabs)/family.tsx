import { View } from 'react-native';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { useAudience, useStore } from '../../store/store';
import { Icon, type IconName } from '../../ui/Icon';
import { Divider, Screen, Section } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { space } from '../../ui/tokens';

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'camera', title: 'הילד מצלם', text: 'רואים מה בצלחת וכמה פחמימות, עם טווח.' },
  { icon: 'check', title: 'ההורה מאשר', text: 'החישוב לפי היחס שהגדרתם מופיע רק אצל ההורה. אפשר לאשר או לשנות.' },
  { icon: 'syringe', title: 'הילד מסמן שהוזרק', text: 'הכמות שאושרה מופיעה בגדול, והרישום נכנס ליומן עם השעה.' },
];

export default function Family() {
  const c = useColors();
  const { state } = useStore();
  const audience = useAudience();
  return (
    <Screen title="משפחה">
      <DemoBanner />
      <Section>
        {STEPS.map((s, i) => (
          <View key={s.title}>
            {i > 0 ? <Divider /> : null}
            <View style={{ flexDirection: 'row', gap: space.md }}>
              <Icon name={s.icon} color={c.actionText} size={26} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="headline">{s.title}</Text>
                <Text tone="secondary">{s.text}</Text>
              </View>
            </View>
          </View>
        ))}
      </Section>
      <View style={{ gap: space.sm, paddingHorizontal: space.lg }}>
        <Text variant="headline">שני טלפונים: עוד לא</Text>
        <Text tone="secondary">
          {audience === 'adult'
            ? 'קישור בין הורה לילד יגיע עם חשבונות ושרת.'
            : `כרגע ההורה ו${state.profile?.displayName?.trim() || 'הילד/ה'} משתמשים באותו מכשיר ומחליפים מסך בלשונית היום. אין נעילה בין המסכים, ואין התראות לטלפון אחר.`}
        </Text>
      </View>
    </Screen>
  );
}

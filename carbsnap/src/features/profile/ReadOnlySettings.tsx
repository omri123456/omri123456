import { View } from 'react-native';
import type { PatientSettings } from '../../domain/types';
import { formatGlucose } from '../../domain/units';
import { Row, Section } from '../../ui/Layout';
import { ltr } from '../../ui/bidi';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

/** The medical settings for someone who may see them and not change them. */
export function ReadOnlySettings({ settings: s }: { settings: PatientSettings }) {
  const g = (v: number) => (v > 0 ? `${formatGlucose(v, s.glucoseUnit)} ${s.glucoseUnit}` : null);
  const rows: [string, string | null | undefined][] = [
    ['מתן אינסולין', s.deliveryMethod === 'pump' ? `משאבה ${s.pumpModel}`.trim() : 'עטים'],
    ['חיישן', s.cgmModel],
    ['סוג האינסולין', s.insulinType],
    ...s.icrSchedule.map((e) => [`גרם פחמימות ליחידה, מ-${e.start}`, String(e.icr)] as [string, string]),
    ['רגישות לאינסולין', g(s.isf)],
    ['יעד הסוכר', g(s.targetBg)],
    ['מינון מרבי', s.maxDose == null ? null : `${s.maxDose} יח׳`],
  ];
  return (
    <Section heading="ההגדרות הרפואיות" footer="מי שמנהל את היומן יכול לשנות אותן.">
      <View style={{ gap: space.md }}>
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <Row key={k}><Text tone="secondary" style={{ flex: 1 }}>{k}</Text><Text variant="headline" numeric align="left">{/^[\d.]+ m/.test(v!) ? ltr(v!) : v}</Text></Row>
        ))}
      </View>
    </Section>
  );
}

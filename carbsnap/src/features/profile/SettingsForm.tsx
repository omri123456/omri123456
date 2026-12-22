import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { DOSE_CALCULATION_FOR_ADULTS as CALC } from '../../domain/bolus/featureFlags';
import { RANGES, validateSettings, type SettingsErrors } from '../../domain/settingsValidation';
import type { DeliveryMethod, GlucoseUnit, PatientSettings } from '../../domain/types';
import { fromMgdl, toMgdl } from '../../domain/units';
import { Button } from '../../ui/Button';
import { Chip, Field } from '../../ui/Field';
import { Icon } from '../../ui/Icon';
import { Row, Section } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { space } from '../../ui/tokens';

interface Draft {
  deliveryMethod: DeliveryMethod;
  pumpModel: string;
  cgmModel: string;
  insulinType: string;
  icr: { start: string; icr: string }[];
  isf: string;
  targetBg: string;
  duration: string;
  step: string;
  maxDose: string;
  unit: GlucoseUnit;
}

const num = (s: string) => Number(s.trim().replace(',', '.'));
const show = (n: number, unit: GlucoseUnit) => (unit === 'mg/dL' ? String(Math.round(n)) : fromMgdl(n, unit).toFixed(1));

function toDraft(s: PatientSettings | null): Draft {
  if (!s)
    return {
      deliveryMethod: 'pump', pumpModel: '', cgmModel: '', insulinType: '',
      icr: [{ start: '06:00', icr: '' }, { start: '11:00', icr: '' }, { start: '17:00', icr: '' }],
      isf: '', targetBg: '', duration: '', step: '0.5', maxDose: '', unit: 'mg/dL',
    };
  return {
    deliveryMethod: s.deliveryMethod, pumpModel: s.pumpModel, cgmModel: s.cgmModel, insulinType: s.insulinType,
    icr: s.icrSchedule.map((e) => ({ start: e.start, icr: String(e.icr) })),
    isf: show(s.isf, s.glucoseUnit), targetBg: show(s.targetBg, s.glucoseUnit), duration: String(s.insulinDurationHours), step: String(s.doseStep ?? (s.deliveryMethod === 'pump' ? 0.1 : 0.5)), maxDose: s.maxDose?.toString() ?? '', unit: s.glucoseUnit,
  };
}

function fromDraft(d: Draft): PatientSettings {
  return {
    deliveryMethod: d.deliveryMethod, pumpModel: d.pumpModel.trim(), cgmModel: d.cgmModel.trim(), insulinType: d.insulinType.trim(),
    icrSchedule: d.icr.filter((e) => (CALC ? e.start || e.icr : num(e.icr) > 0)).map((e) => ({ start: e.start, icr: num(e.icr) })),
    isf: toMgdl(num(d.isf), d.unit), targetBg: toMgdl(num(d.targetBg), d.unit), insulinDurationHours: num(d.duration), glucoseUnit: d.unit,
    doseStep: num(d.step), maxDose: d.maxDose.trim() === '' ? undefined : num(d.maxDose),
  };
}

export function SettingsForm({ initial, submitLabel, onSubmit }: { initial: PatientSettings | null; submitLabel: string; onSubmit: (s: PatientSettings) => void }) {
  const c = useColors();
  const [d, setD] = useState<Draft>(() => toDraft(initial));
  const [errors, setErrors] = useState<SettingsErrors>({});
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const u = d.unit;
  const isfRange = u === 'mg/dL' ? `${RANGES.isf.min}–${RANGES.isf.max}` : `${(RANGES.isf.min / 18).toFixed(1)}–${(RANGES.isf.max / 18).toFixed(1)}`;

  const switchUnit = (next: GlucoseUnit) => {
    if (next === u) return;
    const conv = (s: string) => (s.trim() === '' || !Number.isFinite(num(s)) ? s : show(toMgdl(num(s), u), next));
    setD((x) => ({ ...x, unit: next, isf: conv(x.isf), targetBg: conv(x.targetBg) }));
  };

  const submit = () => {
    const s = fromDraft(d);
    const e = validateSettings(s, CALC);
    setErrors(e);
    if (Object.keys(e).length === 0) onSubmit(s);
  };

  return (
    <View style={{ gap: space.xl }}>
      <Section heading="טיפול">
        <View style={{ gap: space.md }}>
          <Row style={{ flexWrap: 'wrap' }}>
            <Chip label="משאבה" selected={d.deliveryMethod === 'pump'} onPress={() => set('deliveryMethod', 'pump')} />
            <Chip label="עטים" selected={d.deliveryMethod === 'pens'} onPress={() => set('deliveryMethod', 'pens')} />
          </Row>
          {d.deliveryMethod === 'pump' ? <Field label="דגם משאבה" value={d.pumpModel} onChangeText={(v) => set('pumpModel', v)} /> : null}
          <Field label="חיישן (CGM)" value={d.cgmModel} onChangeText={(v) => set('cgmModel', v)} placeholder="אם יש" />
          <Field label="סוג אינסולין" value={d.insulinType} onChangeText={(v) => set('insulinType', v)} />
        </View>
      </Section>

      <Section heading="יחידות סוכר">
        <Row>
          <Chip label="mg/dL" selected={u === 'mg/dL'} onPress={() => switchUnit('mg/dL')} />
          <Chip label="mmol/L" selected={u === 'mmol/L'} onPress={() => switchUnit('mmol/L')} />
        </Row>
      </Section>

      {CALC ? <>
      <Section heading="יחס פחמימה לפי שעות היום" footer="כמה גרם פחמימה מכוסים ביחידת אינסולין אחת. כל יחס חל מהשעה שלו ועד השעה הבאה.">
        <View style={{ gap: space.md }}>
          {d.icr.map((e, i) => (
            <Row key={i} style={{ alignItems: 'flex-end' }}>
              <Field compact label="משעה" inputType="time" value={e.start} placeholder="06:00"
                onChangeText={(v) => set('icr', d.icr.map((x, j) => (j === i ? { ...x, start: v } : x)))} />
              <Field compact label="יחס" value={e.icr} keyboardType="decimal-pad" suffix="ג׳ ליחידה"
                onChangeText={(v) => set('icr', d.icr.map((x, j) => (j === i ? { ...x, icr: v } : x)))} />
              {d.icr.length > 1 ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`הסרת היחס משעה ${e.start}`} style={{ padding: space.md }}
                  onPress={() => set('icr', d.icr.filter((_, j) => j !== i))}>
                  <Icon name="close" size={20} color={c.textSecondary} />
                </Pressable>
              ) : null}
            </Row>
          ))}
          {errors.icrSchedule ? <Text variant="footnote" tone="low">{errors.icrSchedule}</Text> : null}
          <Button kind="plain" icon="plus" label="הוספת שעה" onPress={() => set('icr', [...d.icr, { start: '', icr: '' }])} />
        </View>
      </Section>

      <Section heading="רגישות ויעד">
        <View style={{ gap: space.md }}>
          <Field label="פקטור רגישות (ISF)" value={d.isf} onChangeText={(v) => set('isf', v)} keyboardType="decimal-pad"
            suffix={`${u} ליחידה`} error={errors.isf} hint={`בכמה יחידה אחת מורידה את הסוכר. טווח סביר: ${isfRange}`} />
          <Field label="ערך יעד" value={d.targetBg} onChangeText={(v) => set('targetBg', v)} keyboardType="decimal-pad" suffix={u} error={errors.targetBg} />
          <Field label="משך פעולת האינסולין" value={d.duration} onChangeText={(v) => set('duration', v)} keyboardType="decimal-pad" suffix="שעות" error={errors.insulinDurationHours} />
        </View>
      </Section>

      </> : null}

      <Section heading="גבולות למינון" footer={CALC ? 'בלי מינון מרבי לא יוצג חישוב. חישוב שעובר אותו נחסם, ולא נחתך.' : 'אי אפשר לאשר או לרשום כמות מעל המינון המרבי.'}>
        <View style={{ gap: space.md }}>
          <Field label="מינון מרבי להזרקה אחת" value={d.maxDose} onChangeText={(v) => set('maxDose', v)} keyboardType="decimal-pad" suffix="יח׳" error={errors.maxDose} />
          <Text variant="subhead" tone="secondary">הקפיצה הקטנה ביותר</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            {['0.1', '0.5', '1'].map((v) => <Chip key={v} label={`${v} יח׳`} selected={d.step === v} onPress={() => set('step', v)} />)}
          </Row>
        </View>
      </Section>

      <Text variant="footnote" tone="secondary">
        את הערכים האלה קובע הצוות המטפל. האפליקציה רק בודקת שאין טעות הקלדה, ולא מציעה ערכים.
      </Text>
      <Button large label={submitLabel} onPress={submit} haptic />
    </View>
  );
}

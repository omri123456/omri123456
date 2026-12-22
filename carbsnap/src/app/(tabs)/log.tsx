import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { toCsv, toPrintableHtml } from '../../domain/clinicExport';
import { addDays, clinicWindow, mealsInWindow, parseLocalDate, toYmd } from '../../domain/clinicWeek';
import { givenUnits } from '../../domain/dose';
import { observations } from '../../domain/patterns';
import { formatGlucose } from '../../domain/units';
import { ClinicCard } from '../../features/clinic/ClinicCard';
import { downloadText, printHtml } from '../../features/clinic/exportFile';
import { CLAUDE_PAGE } from '../../features/recognize/claudePage';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Row, Screen, Section } from '../../ui/Layout';
import { MealLine } from '../../features/meal/MealLine';
import { Segmented } from '../../ui/Segmented';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { space } from '../../ui/tokens';

const ddmm = (d: Date) => d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function Log() {
  const { state, setClinicVisit } = useStore();
  const c = useColors();
  const settings = state.settings!;
  const unit = settings.glucoseUnit;
  const [view, setView] = useState<'meals' | 'clinic' | 'patterns'>('meals');
  const params = useLocalSearchParams<{ view?: string }>();
  useEffect(() => {
    if (params.view === 'clinic') setView('clinic');
  }, [params.view]);
  const [visitText, setVisitText] = useState(state.clinicVisit?.visitDate ?? '');
  const [visitError, setVisitError] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const now = new Date();

  const saveVisit = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(visitText) || Number.isNaN(parseLocalDate(visitText).getTime())) {
      setVisitError('בוחרים תאריך');
      return;
    }
    setVisitError(null);
    setClinicVisit({ visitDate: visitText, exportedAt: null });
  };

  const visit = state.clinicVisit;
  const reportMeals = visit ? mealsInWindow(state.meals, visit.visitDate) : [];

  const exportReport = async (kind: 'pdf' | 'csv') => {
    if (!visit) return;
    const w = clinicWindow(visit.visitDate);
    const name = `יומן-ביקורת-${visit.visitDate}`;
    const ok =
      kind === 'csv'
        ? await downloadText(`${name}.csv`, toCsv(reportMeals, unit), 'text/csv;charset=utf-8')
        : printHtml(
            toPrintableHtml(reportMeals, unit, {
              patientName: state.profile?.displayName ?? '',
              visitDate: ddmm(parseLocalDate(visit.visitDate)),
              periodLabel: `${ddmm(w.start)} עד ${ddmm(addDays(w.end, -1))}`,
              settingsSummary: `${settings.deliveryMethod === 'pump' ? `משאבה ${settings.pumpModel}` : 'עטים'}${settings.cgmModel ? ` · חיישן ${settings.cgmModel}` : ''}${settings.insulinType ? ` · ${settings.insulinType}` : ''}${settings.icrSchedule.length ? ` · יחס פחמימה: ${settings.icrSchedule.map((e) => `${e.start} 1:${e.icr}`).join(', ')} · ISF ${formatGlucose(settings.isf, unit)} ${unit} · יעד ${formatGlucose(settings.targetBg, unit)} ${unit}` : ''}`,
            }),
          );
    if (ok) setClinicVisit({ ...visit, exportedAt: new Date().toISOString() });
    setExportMsg(ok ? (kind === 'pdf' ? 'בחלון ההדפסה בוחרים "שמירה כ-PDF".' : 'הקובץ ירד למכשיר.') : CLAUDE_PAGE ? 'הקובץ לא נשמר.' : 'הייצוא יגיע בגרסת הטלפון.');
  };

  const obs = observations(state.meals, (v) => `${formatGlucose(v, unit)} ${unit}`);

  // Group meals by day, newest first, with each day's carb total.
  const days: { ymd: string; label: string; total: number; meals: typeof state.meals }[] = [];
  for (const m of state.meals) {
    const ymd = toYmd(new Date(m.eatenAt));
    let d = days.find((x) => x.ymd === ymd);
    if (!d) {
      const date = new Date(m.eatenAt);
      const isToday = ymd === toYmd(now);
      d = { ymd, label: isToday ? 'היום' : date.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' }), total: 0, meals: [] };
      days.push(d);
    }
    d.meals.push(m);
    d.total += m.totalCarbs;
  }

  return (
    <Screen title="יומן">
      <DemoBanner />
      <Segmented value={view} onChange={setView} options={[{ value: 'meals', label: 'ארוחות' }, { value: 'clinic', label: 'ביקורת' }, { value: 'patterns', label: 'דפוסים' }]} />

      {view === 'meals' ? (
        days.length === 0 ? (
          <Text tone="secondary">היומן ריק. ארוחות שנשמרות מופיעות כאן.</Text>
        ) : (
          days.map((d) => (
            <Section key={d.ymd}>
              <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
                <Text variant="title2" accessibilityRole="header">{d.label}</Text>
                <Text variant="subhead" tone="secondary" numeric>{Math.round(d.total)} ג׳, {Math.round(d.meals.reduce((s, m) => s + (givenUnits(m) ?? 0), 0) * 10) / 10} יח׳</Text>
              </Row>
              {d.meals.map((m, i) => (
                <View key={m.id}>
                  {i > 0 ? <View style={{ height: 1, backgroundColor: c.surfaceAlt, marginRight: 72 }} /> : null}
                  <MealLine meal={m} now={now} onPress={() => router.push(`/meal/${m.id}`)} />
                </View>
              ))}
            </Section>
          ))
        )
      ) : null}

      {view === 'clinic' ? (
        <>
          {visit ? <ClinicCard visit={visit} meals={state.meals} now={now} /> : null}
          {visit ? (
            <Section heading="דוח לרופאה">
              <View style={{ gap: space.md }}>
                <Text tone="secondary" numeric>
                  {reportMeals.length} ארוחות בשבוע המעקב, שורה לכל ארוחה: שעה, מזון, פחמימות, אינסולין לאוכל ולתיקון, סוכר לפני ואחרי, הערות.
                </Text>
                <Row style={{ flexWrap: 'wrap' }}>
                  {/* A page on claude.ai cannot open the print dialog. */}
                  {CLAUDE_PAGE ? null : <Button icon="export" label="PDF לרופאה" onPress={() => exportReport('pdf')} disabled={reportMeals.length === 0} />}
                  <Button kind="secondary" icon="export" label="CSV" onPress={() => exportReport('csv')} disabled={reportMeals.length === 0} />
                </Row>
                {exportMsg ? <Text variant="footnote" tone="secondary">{exportMsg}</Text> : null}
              </View>
            </Section>
          ) : null}
          <Section heading="תאריך הביקורת" footer="שבוע לפני התאריך נפתח שבוע מעקב, והאפליקציה מראה מה חסר ביומן.">
            <View style={{ gap: space.md }}>
              <Field label="תאריך" inputType="date" value={visitText} onChangeText={setVisitText} error={visitError} placeholder="2027-01-15" />
              <Row style={{ flexWrap: 'wrap' }}>
                <Button kind="secondary" label="שמירת התאריך" onPress={saveVisit} />
                {visit ? <Button kind="plain" label="הסרה" onPress={() => { setClinicVisit(null); setVisitText(''); }} /> : null}
              </Row>
            </View>
          </Section>
        </>
      ) : null}

      {view === 'patterns' ? (
        <View style={{ gap: space.md }}>
          <Text tone="secondary">תצפיות מהיומן לשיחה עם הצוות. האפליקציה לא ממליצה לשנות יחס או מינון.</Text>
          {obs.length === 0 ? (
            <Text tone="secondary">דפוסים מופיעים כשיש לפחות 3 ארוחות מאותו סוג עם סוכר לפני ואחרי.</Text>
          ) : (
            obs.map((o) => (
              <Section key={o.text}>
                <View style={{ gap: space.sm }}>
                  <Text variant="headline">{o.text}</Text>
                  <Text tone="secondary">{o.question}</Text>
                </View>
              </Section>
            ))
          )}
        </View>
      ) : null}
    </Screen>
  );
}

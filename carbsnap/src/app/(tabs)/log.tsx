import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { toCsv, toPrintableHtml } from '../../domain/clinicExport';
import { addDays, clinicWindow, mealsInWindow, parseLocalDate, toYmd } from '../../domain/clinicWeek';
import { observations } from '../../domain/patterns';
import { formatGlucose } from '../../domain/units';
import { ClinicCard } from '../../features/clinic/ClinicCard';
import { downloadText, printHtml } from '../../features/clinic/exportFile';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Chip, Field } from '../../ui/Field';
import { Row, Screen, Section } from '../../ui/Layout';
import { MealResponseCard } from '../../ui/MealResponseCard';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

const ddmm = (d: Date) => d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function Log() {
  const { state, setClinicVisit } = useStore();
  const settings = state.settings!;
  const unit = settings.glucoseUnit;
  const [view, setView] = useState<'list' | 'patterns'>('list');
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

  const exportReport = (kind: 'pdf' | 'csv') => {
    if (!visit) return;
    const w = clinicWindow(visit.visitDate);
    const name = `יומן-ביקורת-${visit.visitDate}`;
    const ok =
      kind === 'csv'
        ? downloadText(`${name}.csv`, toCsv(reportMeals, unit), 'text/csv;charset=utf-8')
        : printHtml(
            toPrintableHtml(reportMeals, unit, {
              patientName: state.profile?.displayName ?? '',
              visitDate: ddmm(parseLocalDate(visit.visitDate)),
              periodLabel: `${ddmm(w.start)} עד ${ddmm(addDays(w.end, -1))}`,
              settingsSummary: `${settings.deliveryMethod === 'pump' ? `משאבה ${settings.pumpModel}` : 'עטים'}${settings.cgmModel ? ` · חיישן ${settings.cgmModel}` : ''}${settings.insulinType ? ` · ${settings.insulinType}` : ''} · יחס פחמימה: ${settings.icrSchedule.map((e) => `${e.start} 1:${e.icr}`).join(', ')} · ISF ${formatGlucose(settings.isf, unit)} ${unit} · יעד ${formatGlucose(settings.targetBg, unit)} ${unit}`,
            }),
          );
    if (ok) setClinicVisit({ ...visit, exportedAt: new Date().toISOString() });
    setExportMsg(ok ? (kind === 'pdf' ? 'בחלון ההדפסה בוחרים "שמירה כ-PDF".' : 'הקובץ ירד למכשיר.') : 'הייצוא יגיע בגרסת הטלפון.');
  };

  const obs = observations(state.meals, (v) => `${formatGlucose(v, unit)} ${unit}`);

  return (
    <Screen title="יומן">
      <Section heading="הביקורת הבאה" footer="שבוע לפני התאריך נפתח שבוע מעקב, והאפליקציה מראה מה חסר ביומן.">
        <View style={{ gap: space.md }}>
          <Field label="תאריך הביקורת" inputType="date" value={visitText} onChangeText={setVisitText} error={visitError} placeholder="2027-01-15" />
          <Row style={{ flexWrap: 'wrap' }}>
            <Button kind="secondary" label="שמירת התאריך" onPress={saveVisit} />
            {visit ? <Button kind="plain" label="הסרה" onPress={() => { setClinicVisit(null); setVisitText(''); }} /> : null}
          </Row>
        </View>
      </Section>

      {visit ? (
        <>
          <ClinicCard visit={visit} meals={state.meals} now={now} />
          <Section heading="דוח לרופאה">
            <View style={{ gap: space.md }}>
              <Text tone="secondary" numeric>
                {reportMeals.length} ארוחות בשבוע המעקב. שורה לכל ארוחה: שעה, מזון, פחמימות, אינסולין לאוכל ולתיקון, סוכר לפני ואחרי, הערות.
              </Text>
              <Row style={{ flexWrap: 'wrap' }}>
                <Button icon="export" label="PDF" onPress={() => exportReport('pdf')} disabled={reportMeals.length === 0} />
                <Button kind="secondary" icon="export" label="CSV" onPress={() => exportReport('csv')} disabled={reportMeals.length === 0} />
              </Row>
              {exportMsg ? <Text variant="footnote" tone="secondary">{exportMsg}</Text> : null}
            </View>
          </Section>
        </>
      ) : null}

      <Row>
        <Chip label="ארוחות" selected={view === 'list'} onPress={() => setView('list')} />
        <Chip label="דפוסים" selected={view === 'patterns'} onPress={() => setView('patterns')} />
      </Row>

      {view === 'list' ? (
        state.meals.length === 0 ? (
          <Text tone="secondary">היומן ריק. ארוחות שנשמרות מופיעות כאן.</Text>
        ) : (
          <View style={{ gap: space.md }}>
            {state.meals.map((m, i) => {
              const day = toYmd(new Date(m.eatenAt));
              const showDay = i === 0 || toYmd(new Date(state.meals[i - 1].eatenAt)) !== day;
              return (
                <View key={m.id} style={{ gap: space.sm }}>
                  {showDay ? (
                    <Text variant="footnote" tone="secondary" accessibilityRole="header">
                      {new Date(m.eatenAt).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}
                    </Text>
                  ) : null}
                  <MealResponseCard meal={m} unit={unit} onPress={() => router.push(`/meal/${m.id}`)} />
                </View>
              );
            })}
          </View>
        )
      ) : (
        <View style={{ gap: space.md }}>
          {obs.length === 0 ? (
            <Text tone="secondary">
              דפוסים מופיעים כשיש לפחות 3 ארוחות מאותו סוג עם סוכר לפני ואחרי. אלה תצפיות לשיחה עם הצוות, לא המלצה לשנות מינון.
            </Text>
          ) : (
            obs.map((o) => (
              <Section key={o.text}>
                <View style={{ gap: space.sm }}>
                  <Text>{o.text}</Text>
                  <Text tone="secondary">{o.question}</Text>
                </View>
              </Section>
            ))
          )}
        </View>
      )}
    </Screen>
  );
}

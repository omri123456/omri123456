import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { fetchHistory, problemText } from '../../cloud/api';
import type { AuditRow, Member } from '../../cloud/rows';
import { accessSummary } from '../../domain/access';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Divider, Row, Section } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { eventText, personName, untilText, type Whose } from './names';

export function useWhose(): Whose {
  const { state } = useStore();
  const kind = state.link?.kind ?? 'child';
  return { name: state.profile?.displayName?.trim() || (kind === 'adult' ? 'בעל/ת היומן' : 'הילד/ה'), kind };
}

/** Everyone with access, and in one line what each of them can do. */
export function People({ heading }: { heading: string }) {
  const c = useColors();
  const { state } = useStore();
  const whose = useWhose();
  const me = state.link!.userId;
  const line = (m: Member) => (
    <View style={{ flex: 1, gap: 2 }}>
      <Text variant="headline">{personName(m, whose)}{m.user_id === me ? ' (הטלפון הזה)' : ''}</Text>
      <Text variant="subhead" tone="secondary" numeric>{[accessSummary(m.preset, m.permissions), untilText(m.until)].filter(Boolean).join('. ')}</Text>
    </View>
  );
  return (
    <Section heading={heading}>
      {state.members.map((m, i) => (
        <View key={m.grant_id}>
          {i > 0 ? <Divider /> : null}
          <Pressable accessibilityRole="button" accessibilityHint="לפרטי הגישה" onPress={() => router.push(`/person?id=${m.grant_id}`)} style={({ pressed }) => ({ minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
            <Row>{line(m)}<Icon name="chevron" size={18} color={c.textSecondary} /></Row>
          </Pressable>
        </View>
      ))}
    </Section>
  );
}

/** Every change to access, and for parents also to the medical settings. */
export function History() {
  const c = useColors();
  const { state } = useStore();
  const whose = useWhose();
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const id = state.link?.patientId;
  useEffect(() => {
    if (id) fetchHistory(id).then(setRows, (e) => setProblem(problemText(e)));
  }, [id, state.members]);
  if (problem) return <Text tone="low">{problem}</Text>;
  if (!rows) return <ActivityIndicator color={c.action} />;
  const shown = all ? rows : rows.slice(0, 12);
  return (
    <Section heading="מה השתנה">
      {rows.length === 0 ? <Text tone="secondary">עוד לא היו שינויים.</Text> : shown.map((e, i) => {
        const t = eventText(e, rows, state.members, whose, state.settings!.glucoseUnit);
        return (
          <View key={e.id} accessible>
            {i > 0 ? <Divider /> : null}
            <Text variant="headline">{t.title}</Text>
            <Text variant="subhead" tone="secondary" numeric>{t.text}</Text>
          </View>
        );
      })}
      {rows.length > shown.length ? <Button kind="plain" label={`עוד ${rows.length - shown.length} שינויים`} onPress={() => setAll(true)} /> : null}
    </Section>
  );
}

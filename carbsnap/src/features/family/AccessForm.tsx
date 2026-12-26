import { useState } from 'react';
import { View } from 'react-native';
import { CHOOSABLE, PERMISSION_HE, togglePermission, withNeeded, type Permission } from '../../domain/access';
import { addDays, parseLocalDate } from '../../domain/clinicWeek';
import { Chip, Field } from '../../ui/Field';
import { Section } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { untilDay } from './names';

type Ends = 'never' | 'today' | 'week' | 'date' | 'kept';
export interface AccessChoice { permissions: Permission[]; until: string | null; /** False while something still has to be read or filled in. */ ready: boolean }

/** What a caregiver or a viewer may do, one right at a time, and until when. */
export function AccessForm({ initial, until, onChange }: { initial: Permission[]; until: string | null; onChange: (v: AccessChoice) => void }) {
  const [chosen, setChosen] = useState(initial);
  const rights = withNeeded(chosen);
  const [ends, setEnds] = useState<Ends>(until ? 'kept' : 'never');
  const [date, setDate] = useState('');
  const [sure, setSure] = useState(initial.includes('care.approve'));

  const tell = (r: Permission[], e: Ends, d: string, s: boolean) => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = /^\d{4}-\d{2}-\d{2}$/.test(d) ? parseLocalDate(d) : null;
    // Until the end of the chosen day, on this phone's clock.
    const at = e === 'kept' ? until : e === 'today' ? addDays(midnight, 1).toISOString() : e === 'week' ? addDays(midnight, 8).toISOString() : e === 'date' && day && day >= midnight ? addDays(day, 1).toISOString() : null;
    onChange({ permissions: r, until: at, ready: (s || !r.includes('care.approve')) && (e !== 'date' || at != null) });
  };
  const right = (p: Permission) => {
    const picked = togglePermission(chosen, p);
    const next = withNeeded(picked);
    const s = next.includes('care.approve') && rights.includes('care.approve') ? sure : false;
    setChosen(picked);
    setSure(s);
    tell(next, ends, date, s);
  };
  const end = (e: Ends) => { setEnds(e); tell(rights, e, date, sure); };

  return (
    <>
      <Section heading="מה אפשר לעשות">
        <View style={{ gap: space.md, alignItems: 'flex-start' }}>
          <Text tone="secondary">ארוחות ופחמימות רואים תמיד. את השאר בוחרים.</Text>
          {CHOOSABLE.map((p) => <Chip key={p} label={PERMISSION_HE[p]} selected={rights.includes(p)} onPress={() => right(p)} />)}
          {rights.includes('care.approve') ? (
            <View style={{ gap: space.sm, alignItems: 'flex-start', paddingTop: space.sm }}>
              <Text>מי שמאשר כמויות מחליט כמה אינסולין יינתן, בלי אישור נוסף שלכם. נותנים את זה רק למי שיודע לטפל בסוכרת.</Text>
              <Chip label="הבנתי, לאפשר אישור כמויות" selected={sure} onPress={() => { setSure(!sure); tell(rights, ends, date, !sure); }} />
            </View>
          ) : null}
        </View>
      </Section>
      <Section heading="עד מתי">
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {until ? <Chip label={untilDay(until)} selected={ends === 'kept'} onPress={() => end('kept')} /> : null}
            <Chip label="בלי הגבלה" selected={ends === 'never'} onPress={() => end('never')} />
            <Chip label="עד סוף היום" selected={ends === 'today'} onPress={() => end('today')} />
            <Chip label="שבוע" selected={ends === 'week'} onPress={() => end('week')} />
            <Chip label="תאריך אחר" selected={ends === 'date'} onPress={() => end('date')} />
          </View>
          {ends === 'date' ? <Field label="עד סוף היום של" inputType="date" value={date} onChangeText={(v) => { setDate(v); tell(rights, ends, v, sure); }} placeholder="2027-01-15" /> : null}
        </View>
      </Section>
    </>
  );
}

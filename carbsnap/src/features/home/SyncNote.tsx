import { router } from 'expo-router';
import { View } from 'react-native';
import { useAudience, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

/** Says when this phone and the family's diary are out of step. Silent when all is well. */
export function SyncNote() {
  const c = useColors();
  const { state, sync, notice, clearNotice, resetAll } = useStore();
  const child = useAudience() === 'child';
  // A phone that joined with a code has no account to sign in to.
  const waiting = state.outbox.length;
  if (!notice && !(state.link && sync.problem)) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 20, gap: space.sm }}>
      {notice ? (
        <>
          <Text variant="headline">{notice}</Text>
          <Button kind="plain" label="הבנתי" onPress={clearNotice} />
        </>
      ) : sync.problem === 'offline' ? (
        <>
          <Text variant="headline">אין חיבור ליומן המשותף</Text>
          <Text tone="secondary">{waiting ? 'מה שנרשם כאן שמור בטלפון, ויישלח כשהחיבור יחזור.' : 'מוצג המצב האחרון שהגיע.'}</Text>
        </>
      ) : (
        <>
          <Text variant="headline">הטלפון הזה התנתק מהיומן המשותף</Text>
          <Text tone="secondary">{child ? 'מבקשים מההורים קוד חדש כדי להתחבר שוב.' : 'מתחברים שוב עם אותה כתובת מייל.'}</Text>
          <Button kind="secondary" label={child ? 'חיבור מחדש' : 'התחברות'} onPress={() => (child ? resetAll() : router.push('/account'))} />
        </>
      )}
    </View>
  );
}

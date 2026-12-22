import { Pressable, View } from 'react-native';
import { useStore } from '../../store/store';
import { Text } from '../../ui/Text';

/** Shown on every main screen while the sample week is loaded. */
export function DemoBanner() {
  const { state, resetAll } = useStore();
  if (!state.isDemo) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12 }} accessibilityRole="summary">
      <Text variant="subhead" tone="secondary">נתונים לדוגמה בלבד</Text>
      <Pressable accessibilityRole="button" onPress={resetAll} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text variant="subhead" tone="action">יציאה מהדוגמה</Text>
      </Pressable>
    </View>
  );
}

import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useStore } from '../../store/store';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

/** Shown on every main screen while the sample week is loaded. */
export function DemoBanner() {
  const c = useColors();
  const { state, resetAll } = useStore();
  const [confirm, setConfirm] = useState(false);
  if (!state.isDemo) return null;
  return (
    <View style={[styles.wrap, { backgroundColor: c.surfaceAlt }]} accessibilityRole="summary">
      <Text variant="footnote" style={{ flex: 1 }}>
        {confirm ? 'למחוק את נתוני הדוגמה ולהתחיל מחדש?' : 'שבוע לדוגמה: ארוחות אמיתיות ממאגר צמרת, ערכי סוכר מדומים.'}
      </Text>
      {confirm ? (
        <>
          <Pressable accessibilityRole="button" onPress={resetAll} style={styles.btn}><Text variant="footnote" tone="action" style={{ fontWeight: '600' }}>מחיקה</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => setConfirm(false)} style={styles.btn}><Text variant="footnote" tone="action">ביטול</Text></Pressable>
        </>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setConfirm(true)} style={styles.btn}>
          <Text variant="footnote" tone="action" style={{ fontWeight: '600' }}>להתחיל מחדש</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.md },
  btn: { minHeight: 32, justifyContent: 'center', paddingHorizontal: space.xs },
});

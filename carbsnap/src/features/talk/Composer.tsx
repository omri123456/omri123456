import { useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { MAX_TEXT } from '../../domain/talk';
import { Icon } from '../../ui/Icon';
import { useColors } from '../../ui/theme';
import { fontFamily, space, type } from '../../ui/tokens';
import { useDictation } from './useDictation';

/** One line to write in. Enter sends, and the text stays until it was really sent. */
export function Composer({ placeholder, busy, onSend, onPhoto }: { placeholder: string; busy?: boolean; onSend: (text: string) => void; onPhoto?: (text: string) => void }) {
  const c = useColors();
  const [text, setText] = useState('');
  const before = useRef('');
  const mic = useDictation((said) => setText(`${before.current} ${said}`.trim().slice(0, MAX_TEXT)));
  const ready = text.trim() !== '' && !busy;
  const send = () => {
    if (!ready) return;
    void mic?.stop();
    onSend(text.trim());
    setText('');
  };
  return (
    <View style={[styles.bar, { backgroundColor: c.surface, borderColor: c.separator }]}>
      {onPhoto ? (
        <Pressable accessibilityRole="button" accessibilityLabel="הוספת תמונה" accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => { onPhoto(text.trim()); setText(''); }} style={[styles.round, { opacity: busy ? 0.4 : 1 }]}>
          <Icon name="camera" size={24} color={c.actionText} />
        </Pressable>
      ) : null}
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={mic?.listening ? 'מקשיבים' : placeholder}
        placeholderTextColor={c.textSecondary}
        value={text}
        onChangeText={setText}
        onSubmitEditing={send}
        submitBehavior="submit"
        returnKeyType="send"
        maxLength={MAX_TEXT}
        style={[styles.input, { color: c.text }, Platform.OS === 'web' && ({ fontFamily, outlineStyle: 'none' } as object)]}
      />
      {mic ? (
        <Pressable accessibilityRole="button" accessibilityLabel={mic.listening ? 'סיום ההקלטה' : 'דיבור במקום הקלדה'} accessibilityState={{ disabled: busy }} disabled={busy}
          onPress={() => { before.current = text.trim(); mic.toggle(); }} style={[styles.round, mic.listening && { backgroundColor: c.surfaceAlt }, { opacity: busy ? 0.4 : 1 }]}>
          <Icon name={mic.listening ? 'check' : 'mic'} size={24} color={c.actionText} />
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel="שליחה" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={send}
        style={[styles.round, { backgroundColor: ready ? c.action : c.surfaceAlt }]}>
        {busy ? <ActivityIndicator size="small" color={c.textSecondary} /> : <Icon name="arrowUp" size={22} color={ready ? c.onAction : c.textSecondary} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 28, borderWidth: 1, padding: 5 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: space.md, fontSize: type.body.fontSize, textAlign: 'right', writingDirection: 'rtl' },
});

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { MealEditor } from '../../features/meal/MealEditor';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Layout';
import { MealResponseCard } from '../../ui/MealResponseCard';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

function back() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function MealScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, deleteMeal } = useStore();
  const meal = state.meals.find((m) => m.id === id);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!meal) {
    return (
      <Screen title="הארוחה לא נמצאה">
        <Button label="חזרה" onPress={back} />
      </Screen>
    );
  }
  const unit = state.settings!.glucoseUnit;

  return (
    <Screen title={editing ? 'עריכת ארוחה' : 'הארוחה'} trailing={<Button kind="plain" icon="chevron" label="חזרה" onPress={back} />}>
      {editing ? (
        <MealEditor
          initial={meal}
          onSaved={() => setEditing(false)}
          onDelete={() => setConfirmDelete(true)}
        />
      ) : (
        <View style={{ gap: space.lg }}>
          <MealResponseCard meal={meal} unit={unit} />
          <Button label={meal.bgAfter2h == null ? 'הוספת סוכר אחרי ועריכה' : 'עריכה'} onPress={() => setEditing(true)} />
        </View>
      )}
      {confirmDelete ? (
        <View style={{ gap: space.sm }}>
          <Text>למחוק את הארוחה מהיומן? אי אפשר לבטל.</Text>
          <Button label="מחיקה" onPress={() => { deleteMeal(meal.id); back(); }} />
          <Button kind="secondary" label="ביטול" onPress={() => setConfirmDelete(false)} />
        </View>
      ) : null}
    </Screen>
  );
}

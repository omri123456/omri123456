import { router } from 'expo-router';
import { useState } from 'react';
import { MealEditor } from '../../features/meal/MealEditor';
import { Screen } from '../../ui/Layout';

export default function Capture() {
  // A fresh editor after each save.
  const [key, setKey] = useState(0);
  return (
    <Screen title="ארוחה חדשה">
      <MealEditor
        key={key}
        onSaved={(m) => {
          setKey((k) => k + 1);
          router.push(`/meal/${m.id}`);
        }}
      />
    </Screen>
  );
}

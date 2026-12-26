import { router } from 'expo-router';
import { History, People } from '../features/family/People';
import { useAudience, useCan, useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Layout';
import { Text } from '../ui/Text';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** For the child: who can see me, always open to read. For parents: every change that was made. */
export default function PeopleScreen() {
  const { state } = useStore();
  const child = useAudience() === 'child';
  const can = useCan();
  const trailing = <Button kind="plain" icon="back" label="חזרה" onPress={back} />;
  if (!state.link) return <Screen title="היומן רק במכשיר הזה" trailing={trailing}><Text>אף אחד אחר לא רואה אותו.</Text></Screen>;
  return (
    <Screen title={child ? 'מי רואה את היומן שלי' : 'היסטוריית השינויים'} trailing={trailing}>
      {child ? <Text tone="secondary">כל מי שיש לו גישה מופיע כאן, וגם כל שינוי.</Text> : null}
      {child ? <People heading="עכשיו" /> : null}
      {child || can('access.manage') ? <History /> : null}
    </Screen>
  );
}

import { useEffect, useRef, useState } from 'react';
import { pageDictation, type Dictation } from '../recognize/claudePage';

/** `null` where there is no microphone to offer. `hear` gets the whole phrase so far, each time it changes. */
export function useDictation(hear: (text: string) => void): { listening: boolean; toggle: () => void; stop: () => Promise<void> } | null {
  const [d, setD] = useState<Dictation | null>(null);
  const [listening, setListening] = useState(false);
  const settled = useRef('');
  const live = useRef(false);
  const cb = useRef(hear);
  useEffect(() => {
    cb.current = hear;
  });
  useEffect(() => {
    let on = true;
    void pageDictation().then((x) => {
      if (!on || !x) return;
      // Several writing lines can exist at once. Only the one that started listening hears.
      const join = (t: string) => `${settled.current} ${t}`.trim();
      x.onPartial(({ text }) => on && live.current && cb.current(join(text)));
      x.onFinal(({ text }) => {
        if (!on || !live.current) return;
        settled.current = join(text);
        cb.current(settled.current);
      });
      x.onState(({ state }) => {
        if (!on || !live.current) return;
        setListening(state === 'listening');
        if (state === 'idle') live.current = false;
      });
      setD(x);
    });
    return () => {
      on = false;
    };
  }, []);
  useEffect(() => () => {
    if (live.current) void d?.stop().catch(() => {});
  }, [d]);
  if (!d) return null;
  const stop = async () => {
    if (live.current) await d.stop().catch(() => {});
    live.current = false;
    setListening(false);
  };
  return {
    listening,
    stop,
    toggle: () => {
      if (live.current) return void stop();
      settled.current = '';
      live.current = true;
      // Nothing may come between the press and this call.
      d.start().catch((e: { code?: string } | undefined) => {
        live.current = false;
        setListening(false);
        if (e?.code === 'not_granted') setD(null);
      });
    },
  };
}

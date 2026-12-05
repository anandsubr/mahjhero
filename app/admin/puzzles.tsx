import { useCallback, useEffect, useRef, useState } from 'react';
import { Redirect, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import BackRow from '../../components/BackRow';
import Button from '../../components/Button';
import Card from '../../components/Card';
import ErrorBanner from '../../components/ErrorBanner';
import PuzzleTiles from '../../components/PuzzleTiles';
import Screen from '../../components/Screen';
import TextField from '../../components/TextField';
import { GENERIC_ERROR } from '../../lib/constants';
import { goBack } from '../../lib/navigation';
import {
  addPuzzle,
  deletePuzzle,
  fetchPuzzles,
  livePuzzleId,
  nextMonday,
  OPTIONS_MAX,
  OPTIONS_MIN,
  parseTiles,
  updatePuzzle,
  type Puzzle,
  type PuzzleInput,
} from '../../lib/puzzles';
import { useSession } from '../../lib/session';
import { colors, space, type } from '../../lib/theme';

/**
 * The admin-only screen behind Profile's "Puzzles" row (app/profile.tsx),
 * gated there on `profile.is_admin`, the same as app/admin/greetings.tsx.
 * This screen doesn't re-check the flag: RLS (puzzles_admin_all,
 * 20261201090000_weekly_puzzle.sql) is the backstop, and a non-admin who
 * comes here directly gets an empty list and a worded refusal on save.
 *
 * Each game shows the newest puzzle published on or before its date, so a
 * puzzle dated next Monday becomes "Tonight's warm-up" for that whole week.
 */

type Draft = {
  tiles: string;
  question: string;
  options: string[];
  answer: number | null;
  explanation: string;
  author: string;
  publishOn: string;
};

function emptyDraft(): Draft {
  return {
    tiles: '',
    question: '',
    options: ['', ''],
    answer: null,
    explanation: '',
    author: '',
    publishOn: nextMonday(new Date()),
  };
}

function draftFrom(p: Puzzle): Draft {
  return {
    tiles: p.tiles.join(' '),
    question: p.question,
    options: [...p.options],
    answer: p.answer,
    explanation: p.explanation,
    author: p.author,
    publishOn: p.publish_on,
  };
}

/** The draft as a save, or the first thing wrong with it. The rest of the
 *  limits are lib/puzzles.ts's validatePuzzle, run by add/updatePuzzle. */
function toInput(d: Draft): { input: PuzzleInput | null; error: string | null } {
  const parsed = parseTiles(d.tiles);
  if (parsed.error !== null) return { input: null, error: parsed.error };
  if (d.answer === null) return { input: null, error: 'Choose the correct answer.' };
  return {
    input: {
      tiles: parsed.tiles,
      question: d.question,
      options: d.options,
      answer: d.answer,
      explanation: d.explanation,
      author: d.author,
      publish_on: d.publishOn.trim(),
    },
    error: null,
  };
}

function PuzzleForm({
  draft,
  onChange,
  busy,
  saveLabel,
  onSave,
  onCancel,
}: {
  draft: Draft;
  onChange: (next: Draft) => void;
  busy: boolean;
  saveLabel: string;
  onSave: () => void;
  onCancel?: () => void;
}) {
  const parsed = draft.tiles.trim().length > 0 ? parseTiles(draft.tiles) : null;
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });

  function setOption(i: number, text: string) {
    const options = [...draft.options];
    options[i] = text;
    set({ options });
  }

  function removeOption(i: number) {
    const options = draft.options.filter((_, j) => j !== i);
    let answer = draft.answer;
    if (answer === i) answer = null;
    else if (answer !== null && answer > i) answer -= 1;
    set({ options, answer });
  }

  return (
    <View style={styles.form}>
      <TextField
        label="Tiles"
        value={draft.tiles}
        onChangeText={(tiles) => set({ tiles })}
        placeholder="2B 2B J 5D"
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <Text style={styles.helper}>
        Codes with spaces between: 1B–9B bams, 1C–9C craks, 1D–9D dots, N E S W, RD GD WD
        (soap), F flower, J joker. Up to 14.
      </Text>
      {parsed?.tiles ? <PuzzleTiles tiles={parsed.tiles} testID="tiles-preview" /> : null}
      {parsed?.error ? <Text style={styles.invalid}>{parsed.error}</Text> : null}

      <TextField
        label="Question"
        value={draft.question}
        onChangeText={(question) => set({ question })}
        rows={3}
        maxLength={300}
      />

      {draft.options.map((option, i) => {
        const correct = draft.answer === i;
        return (
          <View key={i} style={styles.option}>
            <TextField
              label={`Option ${i + 1}`}
              value={option}
              onChangeText={(text) => setOption(i, text)}
            />
            <View style={styles.optionActions}>
              <Pressable
                accessibilityRole="radio"
                aria-checked={correct}
                accessibilityLabel={`Option ${i + 1} is the correct answer`}
                disabled={busy}
                onPress={() => set({ answer: i })}
                style={styles.radioRow}
              >
                <View style={[styles.radio, correct ? styles.radioOn : null]} />
                <Text style={styles.radioLabel}>Correct answer</Text>
              </Pressable>
              {draft.options.length > OPTIONS_MIN ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove option ${i + 1}`}
                  disabled={busy}
                  onPress={() => removeOption(i)}
                >
                  <Text style={styles.remove}>Remove</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}
      {draft.options.length < OPTIONS_MAX ? (
        <Button
          variant="ghost"
          big={false}
          disabled={busy}
          onPress={() => set({ options: [...draft.options, ''] })}
        >
          Add an option
        </Button>
      ) : null}

      <TextField
        label="Explanation"
        value={draft.explanation}
        onChangeText={(explanation) => set({ explanation })}
        rows={4}
        maxLength={1000}
      />
      <TextField
        label="Author"
        value={draft.author}
        onChangeText={(author) => set({ author })}
        maxLength={80}
      />
      <TextField
        label="Publish on (YYYY-MM-DD)"
        value={draft.publishOn}
        onChangeText={(publishOn) => set({ publishOn })}
        autoCorrect={false}
      />

      <View style={styles.editActions}>
        <Button variant="secondary" big={false} disabled={busy} onPress={onSave}>
          {saveLabel}
        </Button>
        {onCancel ? (
          <Button variant="ghost" big={false} disabled={busy} onPress={onCancel}>
            Cancel
          </Button>
        ) : null}
      </View>
    </View>
  );
}

export default function AdminPuzzlesScreen() {
  const { session, loading } = useSession();
  const router = useRouter();

  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newDraft, setNewDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  // One puzzle open for editing at a time, as on the greetings screen.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(emptyDraft);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await fetchPuzzles();
    setPuzzles(result);
    if (result === null) setError(GENERIC_ERROR);
    setReady(true);
  }, []);

  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) return;
    void load();
  }, [userId, load]);

  async function run(work: () => Promise<boolean>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const ok = await work();
    if (ok) await load();
    busyRef.current = false;
    setBusy(false);
  }

  function onAdd() {
    void run(async () => {
      const { input, error: invalid } = toInput(newDraft);
      if (!input) {
        setError(invalid);
        return false;
      }
      const { error: refusal } = await addPuzzle(input);
      if (refusal) {
        setError(refusal);
        return false;
      }
      setNewDraft(emptyDraft());
      return true;
    });
  }

  function onSaveEdit() {
    if (!editingId) return;
    const id = editingId;
    void run(async () => {
      const { input, error: invalid } = toInput(editDraft);
      if (!input) {
        setError(invalid);
        return false;
      }
      const { error: refusal } = await updatePuzzle(id, input);
      if (refusal) {
        setError(refusal);
        return false;
      }
      setEditingId(null);
      return true;
    });
  }

  function onDelete(id: string) {
    void run(async () => {
      const { error: refusal } = await deletePuzzle(id);
      setConfirmingDeleteId(null);
      if (refusal) {
        setError(refusal);
        return false;
      }
      return true;
    });
  }

  function onStartEdit(p: Puzzle) {
    setConfirmingDeleteId(null);
    setEditingId(p.id);
    setEditDraft(draftFrom(p));
  }

  const backRow = (
    <BackRow
      label="Profile"
      onPress={() => goBack(router, '/profile')}
      accessibilityLabel="Back to Profile"
    />
  );

  if (loading) {
    return (
      <Screen contentStyle={[styles.container, styles.fill]}>
        {backRow}
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accentColor} />
        </View>
      </Screen>
    );
  }
  if (!session) return <Redirect href="/sign-in" />;

  const liveId = puzzles ? livePuzzleId(puzzles, new Date()) : null;

  return (
    <Screen scroll contentStyle={styles.container}>
      {backRow}

      <Text style={styles.heading}>Puzzles</Text>
      <Text style={styles.intro}>
        Tonight's warm-up on game pages. Each game shows the newest puzzle published on or
        before its date. The answer shows once the game starts.
      </Text>

      {error ? <ErrorBanner message={error} /> : null}

      {!ready ? (
        <ActivityIndicator color={colors.accentColor} />
      ) : (puzzles ?? []).length === 0 ? (
        <Text style={styles.intro}>No puzzles yet.</Text>
      ) : (
        (puzzles ?? []).map((p) =>
          editingId === p.id ? (
            <Card key={p.id} style={styles.row}>
              <PuzzleForm
                draft={editDraft}
                onChange={setEditDraft}
                busy={busy}
                saveLabel="Save"
                onSave={onSaveEdit}
                onCancel={() => setEditingId(null)}
              />
            </Card>
          ) : (
            <Card key={p.id} style={styles.row}>
              <View style={styles.rowHead}>
                <Text style={styles.date}>{p.publish_on}</Text>
                {p.id === liveId ? (
                  <View style={styles.live}>
                    <View style={styles.dot} />
                    <Text style={styles.liveText}>Live this week</Text>
                  </View>
                ) : null}
              </View>
              <PuzzleTiles tiles={p.tiles} />
              <Text style={styles.question}>{p.question}</Text>
              <Text style={styles.helper}>
                Answer: {p.options[p.answer] ?? ''}
                {p.author ? ` · by ${p.author}` : ''}
              </Text>
              {confirmingDeleteId === p.id ? (
                <View style={styles.editActions}>
                  <Text style={styles.confirm}>Delete this puzzle?</Text>
                  <Button variant="secondary" big={false} disabled={busy} onPress={() => onDelete(p.id)}>
                    Delete
                  </Button>
                  <Button variant="ghost" big={false} disabled={busy} onPress={() => setConfirmingDeleteId(null)}>
                    Cancel
                  </Button>
                </View>
              ) : (
                <View style={styles.links}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit puzzle for ${p.publish_on}`}
                    disabled={busy}
                    onPress={() => onStartEdit(p)}
                  >
                    <Text style={styles.edit}>Edit</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete puzzle for ${p.publish_on}`}
                    disabled={busy}
                    onPress={() => setConfirmingDeleteId(p.id)}
                  >
                    <Text style={styles.remove}>Delete</Text>
                  </Pressable>
                </View>
              )}
            </Card>
          ),
        )
      )}

      <Text style={styles.subheading}>New puzzle</Text>
      <PuzzleForm
        draft={newDraft}
        onChange={setNewDraft}
        busy={busy}
        saveLabel="Add"
        onSave={onAdd}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: space[6], gap: space[3] },
  fill: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  heading: {
    fontFamily: type.heading,
    fontSize: type.size.h1,
    color: colors.text,
  },
  subheading: {
    fontFamily: type.heading,
    fontSize: type.size.h3,
    color: colors.text,
    marginTop: space[3],
  },
  intro: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    lineHeight: 24,
    color: colors.textMuted,
  },
  helper: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    lineHeight: 22,
    color: colors.textMuted,
  },
  invalid: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    color: colors.accent[700],
  },
  row: { gap: space[2], padding: space[4] },
  rowHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[3],
  },
  date: {
    fontFamily: type.bodyBold,
    fontSize: type.size.bodyLarge,
    color: colors.text,
  },
  live: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.statusDot },
  liveText: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    color: colors.statusText,
  },
  question: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.body,
    color: colors.text,
  },
  links: { flexDirection: 'row', gap: space[4] },
  edit: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    color: colors.accent[700],
  },
  remove: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    color: colors.accent[800],
  },
  confirm: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    color: colors.text,
  },
  editActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[2],
  },
  form: { gap: space[3] },
  option: { gap: space[2] },
  optionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: 44,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.text,
    backgroundColor: 'transparent',
  },
  // An "on" choice is ink (docs/design/RULES.md §3).
  radioOn: { backgroundColor: colors.text },
  radioLabel: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    color: colors.text,
  },
});

import { NOTE_KIND_LABEL, NOTE_KINDS, type LatLng, type NoteKind } from '@tracking/core';
import { spacing } from '@tracking/ui-tokens';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useApp } from '../state/app';
import { useChartColors } from './Charts';
import { Sheet, SheetRow } from './Sheet';
import { Button, Chip, Field, Icon, T, type IconName } from './ui';

export const NOTE_ICON: Record<NoteKind, IconName> = {
  water: 'water-drop',
  campsite: 'night-shelter',
  shelter: 'cottage',
  hazard: 'warning',
  viewpoint: 'visibility',
  food: 'restaurant',
  other: 'sticky-note-2',
};

/** One colour per kind of note, the same everywhere; hazards use the warning colour. */
export function useNoteColor(): (k: NoteKind) => string {
  const { colors: c } = useApp();
  const p = useChartColors();
  const map: Record<NoteKind, string> = { water: p[0]!, campsite: p[5]!, shelter: p[1]!, hazard: c.error, viewpoint: p[6]!, food: p[3]!, other: p[2]! };
  return (k) => map[k];
}

/** A round badge with the note's icon, for the map and for lists. */
export function NoteBadge({ kind, size = 28 }: { kind: NoteKind; size?: number }) {
  const color = useNoteColor()(kind);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={NOTE_ICON[kind]} size={size * 0.55} color="#FFFFFF" />
    </View>
  );
}

export interface NoteDraft {
  id?: string;
  at: LatLng;
  kind: NoteKind;
  text: string;
}

/** Sheet to write a new trail note or change one; Delete shows only for a saved note. */
export function NoteEditor({
  draft,
  onClose,
  onSave,
  onDelete,
  hint,
}: {
  draft: NoteDraft | null;
  onClose: () => void;
  onSave: (d: NoteDraft) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  hint?: string;
}) {
  const [kind, setKind] = useState<NoteKind>('water');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (draft) {
      setKind(draft.kind);
      setText(draft.text);
    }
  }, [draft]);
  if (!draft) return null;
  const save = async () => {
    setBusy(true);
    try {
      await onSave({ ...draft, kind, text: text.trim() });
      onClose();
    } catch (e) {
      Alert.alert('Note not saved', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={!!draft} onClose={onClose} title={draft.id ? 'Trail note' : 'New trail note'} doneLabel="Cancel">
      {hint ? (
        <T v="bodySm" tone="muted">
          {hint}
        </T>
      ) : null}
      <SheetRow title="What is here">
        {NOTE_KINDS.map((k) => (
          <Chip key={k} label={NOTE_KIND_LABEL[k]} icon={NOTE_ICON[k]} selected={kind === k} onPress={() => setKind(k)} />
        ))}
      </SheetRow>
      <Field label="Note (optional)" value={text} onChangeText={setText} placeholder="For example: spring behind the hut, dry in August" multiline maxLength={300} />
      <Button label="Save note" icon="check" onPress={save} loading={busy} />
      {draft.id && onDelete ? (
        <Button
          label="Delete note"
          kind="ghost"
          icon="delete-outline"
          onPress={() =>
            Alert.alert('Delete this note?', undefined, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  await onDelete(draft.id!);
                  onClose();
                },
              },
            ])
          }
        />
      ) : null}
      <View style={{ height: spacing.xs }} />
    </Sheet>
  );
}

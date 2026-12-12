import { spacing } from '@tracking/ui-tokens';
import { useState } from 'react';
import { FlatList, Image, Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, T } from './ui';

/** Full-screen photos you can swipe through. Closes with the back button or the close button. */
export function PhotoViewer({ photos, start, onClose, onDelete }: { photos: Array<{ id: string; path: string; caption?: string }>; start: number | null; onClose: () => void; onDelete?: (id: string) => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(start ?? 0);
  const open = start !== null && photos.length > 0;
  const current = photos[Math.min(index, photos.length - 1)];
  return (
    <Modal visible={open} transparent={false} animationType="fade" onRequestClose={onClose} onShow={() => setIndex(start ?? 0)}>
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        {open ? (
          <FlatList
            data={photos}
            horizontal
            pagingEnabled
            initialScrollIndex={Math.min(start ?? 0, photos.length - 1)}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(p) => p.id}
            onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item }) => <Image source={{ uri: item.path }} style={{ width, height }} resizeMode="contain" accessibilityLabel="Photo" />}
          />
        ) : null}
        <View style={[st.bar, { top: insets.top + spacing.sm }]}>
          <IconButton icon="close" label="Close photo" filled onPress={onClose} />
          <T v="titleMd" style={{ color: '#FFFFFF', flex: 1, textAlign: 'center' }}>{`${Math.min(index, photos.length - 1) + 1} of ${photos.length}`}</T>
          {onDelete && current ? <IconButton icon="delete-outline" label="Remove this photo" filled onPress={() => onDelete(current.id)} /> : <View style={{ width: 48 }} />}
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  bar: { position: 'absolute', left: spacing.md, right: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});

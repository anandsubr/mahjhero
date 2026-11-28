import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { ConfirmSheet } from '../GameForm';
import ReportSheet from '../moderation/ReportSheet';
import { DownloadIcon, FileIcon, MoreHorizontalIcon } from '../icons';
import { fileTypeLabel, formatBytes, type ClubMedia } from '../../lib/club-media';
import { colors, type as typeTokens } from '../../lib/theme';

type Props = {
  file: ClubMedia;
  /** Download / open the file. */
  onOpen: () => void;
  /** Uploader, or a host / co-organizer. */
  canRemove: boolean;
  onRemove: () => void;
  /** Someone else's file: the menu offers Report. */
  canReport?: boolean;
};

export default function FileRow({ file, onOpen, canRemove, onRemove, canReport = false }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reporting, setReporting] = useState(false);
  const type = fileTypeLabel(file.fileName);

  return (
    <View>
      <View style={styles.row}>
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`Open ${file.fileName}`}
          style={styles.main}
        >
          {/* The tile's old 9px type caption is gone (nothing under 16px);
              the type leads the meta line instead. */}
          <View style={styles.tile}>
            <FileIcon size={22} color={colors.accent[700]} />
          </View>
          <View style={styles.texts}>
            <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
              {file.fileName}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {`${type} · ${formatBytes(file.sizeBytes)} · ${file.uploaderName}`}
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`Download ${file.fileName}`}
          style={styles.iconButton}
        >
          <DownloadIcon size={20} color={colors.neutral[700]} />
        </Pressable>
        {canRemove || canReport ? (
          <Pressable
            onPress={() => setMenuOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel="More options"
            accessibilityState={{ expanded: menuOpen }}
            style={styles.iconButton}
          >
            <MoreHorizontalIcon size={20} color={colors.neutral[700]} />
          </Pressable>
        ) : null}
      </View>
      {menuOpen && !confirming && !reporting ? (
        <View style={styles.menu}>
          {canReport ? (
            <Pressable
              onPress={() => setReporting(true)}
              accessibilityRole="button"
              accessibilityLabel="Report"
              style={styles.menuItem}
            >
              <Text style={styles.menuText}>Report</Text>
            </Pressable>
          ) : null}
          {canRemove ? (
            <Pressable
              onPress={() => setConfirming(true)}
              accessibilityRole="button"
              accessibilityLabel="Remove"
              style={styles.menuItem}
            >
              <Text style={styles.menuText}>Remove</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {reporting ? (
        <ReportSheet
          kind="club_media"
          targetId={file.id}
          title="Report this file"
          onClose={() => {
            setReporting(false);
            setMenuOpen(false);
          }}
        />
      ) : null}
      {confirming ? (
        <ConfirmSheet
          title="Remove this file?"
          confirmLabel="Remove"
          cancelLabel="Cancel"
          onConfirm={() => {
            setConfirming(false);
            setMenuOpen(false);
            onRemove();
          }}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60, gap: 4 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, minWidth: 0 },
  tile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.accent[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: { flex: 1, minWidth: 0 },
  name: { fontFamily: typeTokens.bodyBold, fontSize: 16, lineHeight: 22, color: colors.text },
  meta: { fontFamily: typeTokens.bodyRegular, fontSize: typeTokens.size.helper, lineHeight: 20, color: colors.textMuted, marginTop: 2 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  menu: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  menuItem: {
    minHeight: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: 12,
    // The page background, so the chip stands out on the surface card it sits in.
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.divider,
  },
  menuText: { fontFamily: typeTokens.bodyBold, fontSize: 16, lineHeight: 20, color: colors.accent[700] },
});

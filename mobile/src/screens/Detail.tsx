import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Btn, Card, Chip, Eyebrow, H1, MiniRow, RoundBtn, Thumb, useCats, NewCategoryChip } from '../ui';
import { Embed } from '../embed';
import { agoTxt, displayTitle, hashtags, no4 } from '../logic';

export function Detail({ id }: { id: number }) {
  const t = useTheme();
  const C = useCats();
  const { height } = useWindowDimensions();
  const { byId, items, closeDetail, update, remove, openDetail, showToast } = useStore();
  const it = byId(id);
  const [title, setTitle] = useState(it?.title ?? '');
  const [note, setNote] = useState(it?.note ?? '');
  const [creator, setCreator] = useState(it?.creator ?? '');
  const [showCaption, setShowCaption] = useState(false);

  useEffect(() => {
    setTitle(it?.title ?? '');
    setNote(it?.note ?? '');
    setCreator(it?.creator ?? '');
    setShowCaption(false);
    // only when switching items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // creator may arrive later from the embed reader
  useEffect(() => {
    if (it?.creator && !creator) setCreator(it.creator);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [it?.creator]);

  if (!it) return null;

  const toggleCat = (k: string) => {
    const cats = it.cats.includes(k) ? it.cats.filter((c) => c !== k) : [...it.cats, k];
    update(it.id, { cats, sorted: cats.length > 0, filedBy: cats.length ? 'you' : '' });
  };
  const more = items.filter((x) => x.id !== it.id && x.cats.some((c) => it.cats.includes(c))).slice(0, 3);
  const sameCreator = it.creator ? items.filter((x) => x.id !== it.id && x.creator.toLowerCase() === it.creator.toLowerCase()).slice(0, 3) : [];
  const tags = hashtags(it.caption).slice(0, 8);
  const accent = it.cats[0] ? C.color(it.cats[0]) : t.accent;

  return (
    <View style={{ gap: 18 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <RoundBtn icon="back" label="Back" onPress={closeDetail} />
        <Pressable
          onPress={() => Linking.openURL(it.url)}
          style={({ pressed }) => [st.open, { backgroundColor: t.surface, borderColor: t.line, opacity: pressed ? 0.7 : 1 }]}
        >
          <Icon name="ext" size={18} color={t.ink} />
          <Text style={{ fontFamily: F.bodySemi, fontSize: 13, color: t.ink }}>Open in Instagram</Text>
        </Pressable>
      </View>

      {it.shortcode ? <Embed item={it} height={Math.max(360, Math.min(600, height * 0.62))} /> : <Thumb item={it} height={220} />}

      <View>
        <Eyebrow>
          № {no4(it.id)} · {it.cats.length ? it.cats.map((c) => C.name(c)).join(' + ') : 'Unsorted'} · saved {agoTxt(it.savedAt)} · opened {it.opened}×
        </Eyebrow>
        <TextInput
          value={title}
          onChangeText={setTitle}
          onEndEditing={() => title !== it.title && update(it.id, { title: title.trim() })}
          placeholder={displayTitle(it, C.cats)}
          placeholderTextColor={t.ink}
          multiline
          style={[st.title, { color: t.ink }]}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={{ fontFamily: F.body, fontSize: 14, color: t.muted }}>@</Text>
          <TextInput
            value={creator}
            onChangeText={setCreator}
            onEndEditing={() => creator !== it.creator && update(it.id, { creator: creator.trim() })}
            placeholder="creator"
            placeholderTextColor={t.muted}
            autoCapitalize="none"
            style={{ flex: 1, fontFamily: F.body, fontSize: 14, color: t.muted, paddingVertical: 2 }}
          />
        </View>
      </View>

      {tags.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {tags.map((h) => (
            <View key={h} style={[st.tag, { backgroundColor: alpha(accent, 0.14), borderColor: alpha(accent, 0.35) }]}>
              <Text style={{ fontFamily: F.mono, fontSize: 11, color: t.ink }}>#{h}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <Eyebrow>Categories · tap to change</Eyebrow>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {C.cats.map(({ id: k }) => (
            <Chip key={k} label={C.name(k)} color={C.color(k)} on={it.cats.includes(k)} onPress={() => toggleCat(k)} />
          ))}
          <NewCategoryChip onCreated={(id) => update(it.id, { cats: [...it.cats, id], sorted: true, filedBy: 'you' })} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Icon name={it.filedBy === 'you' ? 'user' : it.filedBy.startsWith('folder:') ? 'layers' : it.cats.length ? 'spark' : it.enriched === 0 ? 'clock' : 'inbox'} size={16} color={t.muted} />
          <Text style={{ flex: 1, fontFamily: F.body, fontSize: 13, color: t.muted }}>
            {it.filedBy === 'you'
              ? 'Filed by you. Recollect learns from this.'
              : it.filedBy.startsWith('folder:')
                ? `From your Instagram folder${it.filedBy.includes(',') ? 's' : ''}: ${it.filedBy.slice(7)}.`
                : it.cats.length && it.filedBy
                ? `Auto-filed: ${it.filedBy}.`
                : it.enriched === 0
                  ? 'Reading the caption to file it…'
                  : 'Not filed yet. Pick a category above.'}
          </Text>
        </View>
      </View>

      {it.caption ? (
        <Card style={{ gap: 6, backgroundColor: alpha(t.accent, 0.06) }}>
          <Eyebrow color={t.accent}>From the caption</Eyebrow>
          <Text numberOfLines={showCaption ? undefined : 5} style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: t.ink }}>
            {it.caption}
          </Text>
          {it.caption.length > 220 ? (
            <Pressable onPress={() => setShowCaption((s) => !s)} hitSlop={8}>
              <Text style={{ fontFamily: F.bodySemi, fontSize: 13, color: t.accent }}>{showCaption ? 'Show less' : 'Show all'}</Text>
            </Pressable>
          ) : null}
        </Card>
      ) : it.enriched === 2 ? (
        <Card>
          <Text style={{ fontFamily: F.body, fontSize: 13.5, color: t.muted }}>
            Couldn't read a caption for this one. Add a note below so search can find it.
          </Text>
        </Card>
      ) : null}

      <View style={{ gap: 8 }}>
        <Eyebrow>Your note</Eyebrow>
        <TextInput
          value={note}
          onChangeText={setNote}
          onEndEditing={() => note !== it.note && update(it.id, { note })}
          onBlur={() => note !== it.note && update(it.id, { note })}
          placeholder="Something you'll search for later"
          placeholderTextColor={t.muted}
          multiline
          style={[st.note, { backgroundColor: t.surface, borderColor: t.line, color: t.ink }]}
        />
      </View>

      <Btn
        kind={it.done ? 'ghost' : 'pri'}
        icon={it.done ? undefined : 'check'}
        label={it.done ? 'Marked done · Undo' : 'Mark as done'}
        onPress={() => {
          update(it.id, { done: !it.done });
          if (!it.done) showToast('Done. That is one you actually used.', 'check');
        }}
      />

      {sameCreator.length ? (
        <View style={{ gap: 10 }}>
          <Eyebrow>More from @{it.creator}</Eyebrow>
          {sameCreator.map((x) => (
            <MiniRow key={x.id} item={x} onPress={() => openDetail(x.id)} />
          ))}
        </View>
      ) : null}
      {more.length ? (
        <View style={{ gap: 10 }}>
          <Eyebrow>More like this</Eyebrow>
          {more.map((x) => (
            <MiniRow key={x.id} item={x} onPress={() => openDetail(x.id)} />
          ))}
        </View>
      ) : null}

      <Pressable
        onPress={() =>
          Alert.alert('Delete this save?', 'It is removed from Recollect only, not from Instagram.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                closeDetail();
                await remove(it.id);
              },
            },
          ])
        }
        style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 44 }}
      >
        <Icon name="trash" size={18} color={t.muted} />
        <Text style={{ fontFamily: F.bodySemi, fontSize: 13, color: t.muted }}>Delete from Recollect</Text>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  open: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1 },
  title: { fontFamily: F.display, fontSize: 28, lineHeight: 30, letterSpacing: -0.9, marginTop: 6, paddingVertical: 2 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1 },
  note: { minHeight: 80, borderRadius: 14, borderWidth: 1, padding: 12, fontFamily: F.body, fontSize: 14, textAlignVertical: 'top' },
});

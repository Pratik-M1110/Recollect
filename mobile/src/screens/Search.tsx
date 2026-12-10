import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Body, Card, Chip, Eyebrow, H1, Highlight, MiniRow, Thumb, useCats } from '../ui';
import { agoTxt, displayTitle, search } from '../logic';

export function Search() {
  const t = useTheme();
  const C = useCats();
  const { items, openDetail, searchQ, setSearchQ } = useStore();
  const res = useMemo(() => search(items, searchQ, C.cats), [items, searchQ]);

  // Suggestions built from your own data: creators and categories you actually use.
  const suggestions = useMemo(() => {
    const creators = [...new Set(items.map((i) => i.creator).filter(Boolean))].slice(0, 3).map((c) => '@' + c);
    const cats = [...new Set(items.flatMap((i) => i.cats))].slice(0, 3).map((c) => C.name(c).toLowerCase());
    return [...creators, ...cats, 'last week', 'yesterday'].slice(0, 7);
  }, [items]);

  const top = res.hits[0];
  const strong = top && top.score >= 3;

  return (
    <View style={{ gap: 18 }}>
      <View>
        <Eyebrow>Search by memory</Eyebrow>
        <H1 size={34} style={{ marginTop: 8 }}>
          What do you{'\n'}remember?
        </H1>
      </View>

      <View style={[st.bar, { backgroundColor: t.surface, borderColor: t.accent }]}>
        <Icon name="spark" color={t.ink} />
        <TextInput
          value={searchQ}
          onChangeText={setSearchQ}
          placeholder="a cafe, a creator, last week…"
          placeholderTextColor={t.muted}
          autoFocus={!searchQ}
          returnKeyType="search"
          style={{ flex: 1, fontFamily: F.body, fontSize: 16, color: t.ink, paddingVertical: 0 }}
        />
        {searchQ ? (
          <Pressable onPress={() => setSearchQ('')} hitSlop={10} style={[st.clear, { backgroundColor: t.surface2 }]}>
            <Icon name="x" size={16} color={t.ink} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
        {suggestions.map((s) => (
          <Chip key={s} label={s} onPress={() => setSearchQ(s)} />
        ))}
      </ScrollView>

      {!searchQ.trim() ? (
        <Card>
          <Body muted>
            Type anything you half remember: a word from your note, a creator, a category, or when you saved it ("last week", "march").
          </Body>
        </Card>
      ) : !res.hits.length ? (
        <Card style={{ gap: 6 }}>
          <Text style={{ fontFamily: F.bodySemi, fontSize: 15, color: t.ink }}>Nothing close to that.</Text>
          <Body muted>
            Instagram only shares the link, so search finds words from titles, notes, creators and categories you added. Try one word, or a date like
            "last month".
          </Body>
        </Card>
      ) : (
        <View style={{ gap: 12 }}>
          <Eyebrow>
            {res.hits.length === 1 ? 'Best match' : `Best match · ${res.hits.length} found`}
            {res.dateLabel ? ` · saved ${res.dateLabel}` : ''}
          </Eyebrow>
          <Pressable onPress={() => openDetail(top.item.id)} style={[st.best, { backgroundColor: t.surface, borderColor: t.accent }]}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Thumb item={top.item} width={84} />
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text style={{ fontFamily: F.mono, fontSize: 10.5, letterSpacing: 0.6, textTransform: 'uppercase', color: t.accent }}>
                  {top.words.length ? (strong ? 'Strong match' : 'Possible match') : 'Saved ' + (res.dateLabel ?? '')}
                </Text>
                <Highlight
                  text={displayTitle(top.item, C.cats)}
                  words={top.words}
                  style={{ fontFamily: F.displayBold, fontSize: 18, lineHeight: 21, color: t.ink }}
                />
                <Text style={{ fontFamily: F.body, fontSize: 12.5, color: t.muted }}>
                  {top.item.creator ? `@${top.item.creator} · ` : ''}saved {agoTxt(top.item.savedAt)}
                </Text>
              </View>
            </View>
            {top.words.length ? (
              <View style={[st.why, { backgroundColor: alpha(t.accent, 0.1) }]}>
                <Text style={{ fontFamily: F.mono, fontSize: 10.5, letterSpacing: 0.6, textTransform: 'uppercase', color: t.accent }}>Why it matched</Text>
                <Text style={{ fontFamily: F.body, fontSize: 13, color: t.ink }}>
                  Found "{top.words.join('", "')}" in its {top.fields.join(', ')}.
                </Text>
                {top.item.note ? (
                  <Highlight text={`Your note: "${top.item.note}"`} words={top.words} style={{ fontFamily: F.body, fontSize: 13, color: t.muted }} />
                ) : null}
              </View>
            ) : null}
          </Pressable>
          {res.hits.length > 1 ? (
            <>
              <Eyebrow style={{ marginTop: 4 }}>Also close</Eyebrow>
              {res.hits.slice(1, 20).map((h) => (
                <MiniRow key={h.item.id} item={h.item} onPress={() => openDetail(h.item.id)} />
              ))}
            </>
          ) : null}
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingLeft: 16, paddingRight: 8, borderRadius: 16, borderWidth: 1.5 },
  clear: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  best: { gap: 12, padding: 14, borderRadius: 20, borderWidth: 1.5 },
  why: { borderRadius: 12, padding: 12, gap: 4 },
});

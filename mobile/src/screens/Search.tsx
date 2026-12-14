// Search the way you remember: "I want to learn dsa", "inheritance", "@creator", "aws last year".
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Body, Btn, Chip, Highlight, Row, SearchBox, Title } from '../ui';
import { captionLine, search } from '../logic';
import { topicById } from '../topics';

const IDEAS = ['I want to learn DSA', 'system design', 'money tips', 'useful websites', 'AI tools', 'interview tips', 'government schemes', 'saved last month'];
const PAGE = 40;

export function Search() {
  const t = useTheme();
  const { items, openDetail, searchQ, setSearchQ, tab } = useStore();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (tab === 'search' && !searchQ) {
      const id = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const q = useDeferredValue(searchQ);
  const res = useMemo(() => search(items, q), [items, q]);
  const [limit, setLimit] = useState(PAGE);

  return (
    <View style={{ gap: 16 }}>
      <Title>Search</Title>
      <SearchBox>
        <TextInput
          value={searchQ}
          onChangeText={(v) => {
            setSearchQ(v);
            setLimit(PAGE);
          }}
          placeholder="I want to learn…"
          placeholderTextColor={t.muted}
          ref={inputRef}
          returnKeyType="search"
          style={{ flex: 1, fontFamily: F.medium, fontSize: 16, color: t.ink, paddingVertical: 12 }}
        />
        {searchQ ? (
          <Pressable onPress={() => setSearchQ('')} hitSlop={10} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={16} color={t.ink} />
          </Pressable>
        ) : null}
      </SearchBox>

      {!searchQ.trim() ? (
        <View style={{ gap: 12 }}>
          <Body muted>Type what it was about, in your own words. Topics, captions, creators, your old Instagram folders and dates all count.</Body>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {IDEAS.map((s) => (
              <Chip key={s} label={s} onPress={() => setSearchQ(s)} />
            ))}
          </View>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.muted }}>
            {res.hits.length ? `${res.hits.length} reel${res.hits.length === 1 ? '' : 's'}` : 'Nothing yet'}
            {res.topics.length ? ` · ${res.topics.map((x) => `${topicById(x).emoji} ${topicById(x).name}`).join(', ')}` : ''}
            {res.dateLabel ? ` · saved ${res.dateLabel}` : ''}
          </Text>
          {res.hits.slice(0, limit).map((h) => {
            const cap = captionLine(h.item.caption);
            const line = h.item.title || !cap ? cap : captionLine(h.item.caption.slice(h.item.caption.indexOf(cap) + cap.length));
            return (
              <Row
                key={h.item.id}
                item={h.item}
                onPress={() => openDetail(h.item.id)}
                extra={
                  <>
                    {line && h.words.length ? (
                      <Highlight text={line.length > 90 ? line.slice(0, 89) + '…' : line} words={h.words} style={{ fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: t.ink2 }} />
                    ) : null}
                    <Text style={{ fontFamily: F.medium, fontSize: 12, color: t.accent }}>Matched: {h.why.join(', ')}</Text>
                  </>
                }
              />
            );
          })}
          {res.hits.length > limit ? <Btn kind="ghost" label={`Show more (${res.hits.length - limit} left)`} onPress={() => setLimit((l) => l + PAGE)} /> : null}
          {!res.hits.length ? <Body muted>Try fewer or different words: a topic ("dsa"), something from the caption, or a creator.</Body> : null}
        </View>
      )}
    </View>
  );
}

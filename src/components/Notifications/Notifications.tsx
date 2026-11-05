import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  DeviceEventEmitter,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import appTheme from '../../utils/appTheme';
import {
  requestMarkAllNotificationsSeen,
  requestMarkNotificationSeen,
  requestNotifications,
} from '../../services/backend_helper';
import { NOTIFICATION_RECEIVED_EVENT } from '../../utils/notificationServices';

// News sent from CRM News Management (same flow as the Duke app's Notifications screen):
// All / Unread / Read filter, grouped by date, tap to mark read and read the full news.

export type AppNotification = {
  _id: string;
  title: string;
  message: string;
  image: string;
  seen: boolean;
  createdAt: string;
};

type Filter = 'all' | 'unread' | 'read';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'read', label: 'Read' },
];
const PAGE_SIZE = 20;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const sectionTitle = (value: string) => {
  const date = new Date(value);
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const relativeTime = (value: string) => {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const fullDate = (value: string) =>
  new Date(value).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });

const groupByDate = (items: AppNotification[]) => {
  const sections: { title: string; data: AppNotification[] }[] = [];
  items.forEach(item => {
    const title = sectionTitle(item.createdAt);
    const last = sections[sections.length - 1];
    if (last && last.title === title) last.data.push(item);
    else sections.push({ title, data: [item] });
  });
  return sections;
};

const Notifications = (props: any) => {
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<AppNotification[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [unseenCount, setUnseenCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<AppNotification | null>(null);
  const requestId = useRef(0);
  const sections = useMemo(() => groupByDate(items), [items]);

  const load = useCallback(async (requestedPage = 1) => {
    const id = ++requestId.current;
    const read = filter === 'read' ? true : filter === 'unread' ? false : undefined;
    const res = await requestNotifications(requestedPage, PAGE_SIZE, read);
    if (id !== requestId.current) return;
    const data = res?.data || {};
    const docs: AppNotification[] = Array.isArray(data.docs) ? data.docs : [];
    setItems(current => (requestedPage === 1 ? docs : [...current, ...docs]));
    setPage(data.page || requestedPage);
    setTotalPages(data.totalPages || 1);
    setUnseenCount(data.unseenCount || 0);
    setError('');
  }, [filter]);

  const reload = useCallback(() => {
    setLoading(true);
    load(1)
      .catch(() => { setItems([]); setError('Unable to load notifications. Pull down to try again.'); })
      .finally(() => setLoading(false));
  }, [load]);

  useFocusEffect(reload);

  // A push received while this screen is open shows up without leaving the screen.
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener(NOTIFICATION_RECEIVED_EVENT, () => {
      load(1).catch(() => undefined);
    });
    return () => subscription.remove();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    try { await load(1); } catch { setError('Unable to load notifications. Pull down to try again.'); }
    finally { setRefreshing(false); }
  };

  const onEndReached = async () => {
    if (loading || loadingMore || page >= totalPages) return;
    setLoadingMore(true);
    try { await load(page + 1); } catch { /* keep what is already shown */ }
    finally { setLoadingMore(false); }
  };

  const openItem = (item: AppNotification) => {
    setSelected(item);
    if (item.seen) return;
    // Optimistic: the list and badge update at once; the API call is best-effort.
    setItems(current =>
      filter === 'unread'
        ? current.filter(value => value._id !== item._id)
        : current.map(value => (value._id === item._id ? { ...value, seen: true } : value)),
    );
    setUnseenCount(count => Math.max(0, count - 1));
    requestMarkNotificationSeen(item._id)
      .then(() => DeviceEventEmitter.emit(NOTIFICATION_RECEIVED_EVENT))
      .catch(() => undefined);
  };

  const markAllRead = async () => {
    if (!unseenCount) return;
    try {
      await requestMarkAllNotificationsSeen();
      DeviceEventEmitter.emit(NOTIFICATION_RECEIVED_EVENT);
      reload();
    } catch {
      setError('Unable to mark notifications as read. Please try again.');
    }
  };

  const renderItem = ({ item }: { item: AppNotification }) => (
    <Pressable
      onPress={() => openItem(item)}
      style={({ pressed }) => [styles.row, !item.seen && styles.unreadRow, pressed && { opacity: 0.7 }]}>
      <View style={styles.thumbnail}>
        {item.image ? (
          <Image source={{ uri: item.image }} style={styles.image} resizeMode="cover" />
        ) : (
          <View style={styles.placeholder}>
            <Ionicons name="megaphone-outline" size={26} color={appTheme.DARK_BOTTOMTAB} />
          </View>
        )}
      </View>
      <View style={styles.copy}>
        <View style={styles.titleLine}>
          <Text style={[styles.title, !item.seen && styles.titleUnread]} numberOfLines={1}>
            {item.title || 'Gajra Gro+'}
          </Text>
          {!item.seen && <View style={styles.unreadDot} />}
        </View>
        <Text style={styles.message} numberOfLines={2}>{item.message}</Text>
        <Text style={styles.time}>{relativeTime(item.createdAt)}</Text>
      </View>
    </Pressable>
  );

  return (
    // White behind the status bar so it blends with the header; the page itself is grey.
    <View style={{ flex: 1, backgroundColor: 'white' }}>
      <View style={styles.header}>
        <Pressable
          onPress={() => props.navigation.goBack()}
          hitSlop={6}
          style={({ pressed }) => [styles.headerButton, pressed && { opacity: 0.6 }]}>
          <Ionicons name="chevron-back" size={22} color={appTheme.DARK_BOTTOMTAB} />
        </Pressable>
        <Text style={styles.headerTitle}>Notifications</Text>
        <Pressable
          onPress={markAllRead}
          disabled={!unseenCount}
          hitSlop={6}
          accessibilityLabel="Mark all as read"
          style={({ pressed }) => [styles.headerButton, !unseenCount && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}>
          <Ionicons name="checkmark-done" size={22} color={appTheme.DARK_BOTTOMTAB} />
        </Pressable>
      </View>

      <View style={styles.body}>
        <View style={styles.filters}>
          {FILTERS.map(({ key, label }) => (
            <Pressable
              key={key}
              onPress={() => setFilter(key)}
              style={[styles.chip, filter === key && styles.chipActive]}>
              <Text style={[styles.chipText, filter === key && styles.chipTextActive]}>
                {key === 'unread' && unseenCount ? `${label} (${unseenCount})` : label}
              </Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={appTheme.DARK_BOTTOMTAB} />
          </View>
        ) : (
          <SectionList
            sections={sections}
            keyExtractor={item => item._id}
            renderItem={renderItem}
            renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
            stickySectionHeadersEnabled={false}
            contentContainerStyle={[styles.content, !items.length && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            onEndReached={onEndReached}
            onEndReachedThreshold={0.3}
            ListFooterComponent={loadingMore ? <ActivityIndicator style={{ paddingVertical: 16 }} /> : null}
            ListEmptyComponent={
              <View style={styles.center}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="notifications-outline" size={34} color={appTheme.DARK_BOTTOMTAB} />
                </View>
                <Text style={styles.emptyTitle}>{error ? 'Something went wrong' : 'No notifications yet'}</Text>
                <Text style={styles.emptyText}>{error || 'New updates will appear here.'}</Text>
              </View>
            }
          />
        )}
      </View>

      <Modal visible={!!selected} animationType="slide" transparent onRequestClose={() => setSelected(null)}>
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelected(null)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <ScrollView showsVerticalScrollIndicator={false}>
              {selected?.image ? (
                <Image source={{ uri: selected.image }} style={styles.sheetImage} resizeMode="contain" />
              ) : null}
              <Text style={styles.sheetTitle}>{selected?.title}</Text>
              {selected?.createdAt ? <Text style={styles.sheetDate}>{fullDate(selected.createdAt)}</Text> : null}
              <Text style={styles.sheetMessage}>{selected?.message}</Text>
            </ScrollView>
            <Pressable
              onPress={() => setSelected(null)}
              style={({ pressed }) => [styles.closeButton, pressed && { opacity: 0.8 }]}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'white',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 12,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 4,
    zIndex: 2,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F4F4F4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#1C1C1C' },
  body: { flex: 1, backgroundColor: '#F7F7F7' },
  filters: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },
  chip: {
    height: 36,
    minWidth: 64,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E3E3E3',
    backgroundColor: 'white',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: appTheme.DARK_BOTTOMTAB, borderColor: appTheme.DARK_BOTTOMTAB },
  chipText: { fontSize: 13, fontWeight: '600', color: '#373435' },
  chipTextActive: { color: 'white' },
  content: { paddingHorizontal: 16, paddingBottom: 24 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#1C1C1C', marginTop: 18, marginBottom: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    marginBottom: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EDEDED',
    backgroundColor: 'white',
  },
  unreadRow: { backgroundColor: '#FFF8E8', borderColor: appTheme.NEW_PALLET },
  thumbnail: { width: 60, height: 60, borderRadius: 12, overflow: 'hidden', backgroundColor: '#F4F4F4' },
  image: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: appTheme.NEW_PALLET },
  copy: { flex: 1, minWidth: 0, marginLeft: 12 },
  titleLine: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, minWidth: 0, fontSize: 15, fontWeight: '600', color: '#1C1C1C' },
  titleUnread: { fontWeight: '800' },
  unreadDot: { width: 8, height: 8, borderRadius: 4, marginLeft: 6, backgroundColor: '#E5484D' },
  message: { marginTop: 3, fontSize: 13, lineHeight: 18, color: '#6B6B6B' },
  time: { marginTop: 6, fontSize: 11, color: '#9A9A9A' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FFF1D2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#1C1C1C' },
  emptyText: { marginTop: 4, fontSize: 13, color: '#7A7A7A', textAlign: 'center', paddingHorizontal: 30 },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    maxHeight: '85%',
    backgroundColor: 'white',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  sheetHandle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: '#DDD', marginBottom: 14 },
  sheetImage: { width: '100%', height: 220, borderRadius: 16, backgroundColor: '#F4F4F4', marginBottom: 14 },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: '#1C1C1C' },
  sheetDate: { marginTop: 4, fontSize: 12, color: '#9A9A9A' },
  sheetMessage: { marginTop: 12, fontSize: 15, lineHeight: 22, color: '#373435' },
  closeButton: {
    marginTop: 18,
    height: 48,
    borderRadius: 14,
    backgroundColor: appTheme.DARK_BOTTOMTAB,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontSize: 15, fontWeight: '700', color: 'white' },
});

export default Notifications;

import { useState } from 'react';
import { NotificationBookingActions } from './notification/NotificationBookingActions';
import { usePersistentNotificationFeed } from '../hooks/usePersistentNotificationFeed';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Bell, Check, CircleAlert, CircleDot, RefreshCw, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Button } from './UI';
import { Select } from './Select';
import { HistoryPagination } from './member-booking/HistoryPagination';
import { NotificationGraphic, notificationTimestamp } from './notification/NotificationPresentation';

/** All inboxes share presentation; recipients and action availability stay server controlled. */
export function NotificationInbox() {
  const { user } = useAuth(), { locale } = useLanguage();
  const [query,setQuery]=useState(''),[type,setType]=useState(''),[unreadOnly,setUnreadOnly]=useState(false),[page,setPage]=useState(1);
  const {data:ownItems,pagination,unreadCount:unread,loading,error,busy,markRead,refresh:load}=usePersistentNotificationFeed({page,query,category:type,unreadOnly,onPage:setPage});
  const visible=ownItems,pages=Math.max(1,pagination.totalPages),current=page;
  const filtered = !!(query || type || unreadOnly);
  const clear = () => { setQuery(''); setType(''); setUnreadOnly(false); setPage(1); };
  return <section key={user?.id} className="staff-notification-inbox" aria-label="Notification inbox" aria-busy={loading}>
    <div className="staff-notification-toolbar">
      <label className="staff-notification-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Search notifications" placeholder="Search notifications" maxLength={120} value={query} onChange={event => { setQuery(event.target.value); setPage(1); }}/></label>
      <Select aria-label="Notification type" value={type} onChange={event => { setType(event.target.value); setPage(1); }}><option value="">All updates</option>{['Bookings', 'Payments', 'Packages', 'Attendance', 'Updates'].map(value => <option key={value}>{value}</option>)}</Select>
      <Button variant="secondary" aria-pressed={unreadOnly} onClick={() => { setUnreadOnly(value => !value); setPage(1); }}><CircleDot size={15} aria-hidden="true"/>Unread <span className="staff-notification-count">{unread}</span></Button>
      <Button variant="secondary" aria-label="Refresh notifications" disabled={loading} onClick={() => void load()}><RefreshCw size={16} aria-hidden="true"/></Button>
      {filtered && <Button variant="ghost" onClick={clear}><X size={14} aria-hidden="true"/>Clear filters</Button>}
    </div>
    {error && <div role="alert" className="staff-notification-error"><CircleAlert size={18} aria-hidden="true"/><p>{error}</p><Button variant="secondary" disabled={loading} onClick={() => void load()}>Retry</Button></div>}
    {loading && !ownItems.length && !error ? <p role="status" className="staff-notification-empty">Loading notifications…</p> : visible.length ? <ul className="staff-notification-list">{visible.map(item => <li key={item.id} data-notification-id={item.id} data-notification-read={item.read} data-unread={!item.read || undefined}>
      <NotificationGraphic notice={item}/><div className="staff-notification-content"><div className="staff-notification-title"><h2>{item.title}{!item.read && <span className="staff-notification-dot"><span className="sr-only">Unread</span></span>}</h2><time dateTime={item.createdAt}>{notificationTimestamp(item.createdAt, locale)}</time></div><p>{item.body}</p><div className="staff-notification-row-actions">{item.link && <Link to={item.link} onClick={() => void markRead(item.id)}>{item.actionAvailable===false?'View details':item.actionLabel || 'View details'}<ArrowUpRight size={14} aria-hidden="true"/></Link>}{!item.read&&<Button variant="ghost" disabled={busy.includes(item.id)} loading={busy.includes(item.id)} onClick={() => void markRead(item.id)}><Check size={14} aria-hidden="true"/>Mark read</Button>}</div><NotificationBookingActions notice={item} onChanged={load}/></div>
    </li>)}</ul> : !loading && !error && <div className="staff-notification-empty">{filtered ? <Search size={29} strokeWidth={1.4} aria-hidden="true"/> : <Bell size={29} strokeWidth={1.4} aria-hidden="true"/>}<h2>{filtered ? 'No matching notifications' : 'You’re all caught up'}</h2><p>{filtered ? 'Try another keyword or notification type.' : user?.role === 'badminton_fo' ? 'New badminton booking, package and payment updates will appear here.' : user?.role==='member'?'Booking, payment and package updates will appear here.':user?.role==='coach'?'Booking requests and coaching updates will appear here.':'New operational updates will appear here.'}</p></div>}
    {(ownItems.length > 0 || (!loading && !error)) && <HistoryPagination page={current} totalPages={pages} total={pagination.total} pageSize={20} noun="updates" label="Notification pagination" disabled={loading} onPage={setPage}/>}
  </section>;
}

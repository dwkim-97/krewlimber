import {Award, Camera, ChevronDown, LayoutDashboard, Search} from 'lucide-react';
import {useState} from 'react';
import {Avatar, EmptyState, ErrorNotice, Loading, PageHeading} from '@/components/ui';
import {InfoButton} from '@/components/InfoButton';
import {MemberDashboardDetail} from '@/components/MemberDashboardDetail';
import {TitleBadgeView} from '@/components/TitleList';
import {useResource} from '@/hooks/useResource';
import {hasManagementAccess, ROLE_LABELS} from '@/consts/roles';
import type {Member} from '@/types';
import '@/styles/members.css';

export function Dashboard() {
  const {data, loading, error, reload} = useResource<{members: Member[]}>('/members');
  const [query, setQuery] = useState('');
  const search = query.trim().toLocaleLowerCase();
  const members =
    data?.members.filter(member =>
      `${member.nickname} ${member.fullName} ${member.company}`.toLocaleLowerCase().includes(search)
    ) ?? [];
  return (
    <div className="page-shell members-page">
      <PageHeading title="대시보드">
        <span className="count-pill">
          <LayoutDashboard size={16} aria-hidden="true" />
          {data ? `${data.members.length}명` : '—'}
        </span>
      </PageHeading>
      <div className="toolbar">
        <label className="search-field">
          <Search size={17} aria-hidden="true" />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="닉네임·이름·회사 검색"
            aria-label="닉네임, 이름 또는 회사로 회원 검색"
          />
        </label>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorNotice message={error} retry={reload} />
      ) : members.length ? (
        <ul className="member-dashboard-list" aria-label="회원 대시보드">
          {members.map((member, index) => (
            <MemberRow key={member.id} member={member} index={index} />
          ))}
        </ul>
      ) : (
        <EmptyState title="검색 결과가 없어요" description="닉네임, 이름 또는 회사를 확인해주세요.">
          <button className="button button-outline" onClick={() => setQuery('')}>
            검색 초기화
          </button>
        </EmptyState>
      )}
    </div>
  );
}

function MemberRow({member, index}: {member: Member; index: number}) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <details className="member-dashboard-item" onToggle={event => setOpen(event.currentTarget.open)}>
        <summary className="member-dashboard-row" aria-label={`${member.nickname} 상세 보기`}>
          <Avatar name={member.nickname} index={index} />
          <span className="member-dashboard-identity">
            <span className="member-dashboard-name">
              <strong>{member.nickname}</strong>
              {hasManagementAccess(member.role) && <span className="member-role">{ROLE_LABELS[member.role]}</span>}
              {member.instagramUrl && (
                <a
                  href={member.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="member-instagram"
                  aria-label={`${member.nickname} 인스타그램 프로필 열기`}
                >
                  <Camera size={16} aria-hidden="true" />
                </a>
              )}
            </span>
            <span className="member-dashboard-personal">
              {member.fullName || '이름 미등록'} · {member.company || '소속 미등록'}
            </span>
            {member.titles.length > 0 && (
              <span className="member-dashboard-titles" aria-label="명예의 전당 칭호">
                {member.titles.map(title => (
                  <TitleBadgeView key={title.id} title={title} />
                ))}
              </span>
            )}
            {member.featuredAchievement && (
              <span className="member-dashboard-featured">
                <Award size={13} aria-hidden="true" />
                <span>{member.featuredAchievement.name}</span>
                <InfoButton title={member.featuredAchievement.name}>
                  <p>{member.featuredAchievement.description}</p>
                </InfoButton>
              </span>
            )}
          </span>
          <span className="member-rating">
            <small>Rating</small>
            <strong>{member.rating.toLocaleString()}</strong>
          </span>
          <ChevronDown className="member-row-chevron" size={18} aria-hidden="true" />
        </summary>
        {open && <MemberDashboardDetail memberId={member.id} />}
      </details>
    </li>
  );
}

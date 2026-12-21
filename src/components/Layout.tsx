import {hasManagementAccess} from '@/consts/roles';
import {
  ArrowUpRight,
  Menu,
  X,
  Mountain,
  Megaphone,
  Coins,
  Trophy,
  LayoutDashboard,
  ShieldCheck,
  UserRound,
  LogIn,
  Zap,
  NotebookPen,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {Link, NavLink, Outlet, useLocation} from 'react-router-dom';
import {BrandLogo} from '@/components/BrandLogo';
import {useSession} from '@/hooks/useSession';

export function Layout() {
  const {user} = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const {pathname, hash} = useLocation();
  useEffect(() => {
    if (!menuOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      menuToggle.current?.focus();
    }
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !header.current?.contains(event.target)) setMenuOpen(false);
    }
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [menuOpen]);
  useEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
  }, [pathname, hash]);
  return (
    <>
      <a className="skip-link" href="#main">
        본문으로 이동
      </a>
      <header className="site-header" ref={header}>
        <div className="header-inner">
          <Link to="/" className="brand-link" aria-label="크루라이머 홈" onClick={() => setMenuOpen(false)}>
            <BrandLogo />
          </Link>
          <button
            ref={menuToggle}
            className="menu-toggle"
            aria-label={menuOpen ? '메뉴 닫기' : '메뉴 열기'}
            aria-expanded={menuOpen}
            aria-controls="main-nav"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
          <nav
            id="main-nav"
            className={menuOpen ? 'nav open' : 'nav'}
            aria-label="메인 메뉴"
            onClick={() => setMenuOpen(false)}
          >
            {user?.status === 'approved' && (
              <>
                <NavLink to="/" end>
                  <Mountain size={14} aria-hidden="true" /> 베이스캠프
                </NavLink>
                <NavLink to="/notices">
                  <Megaphone size={14} aria-hidden="true" /> 공지사항
                </NavLink>
                <span className="nav-group-divider" aria-hidden="true" />
                <NavLink to="/meetups">
                  <Zap size={14} aria-hidden="true" /> 번개
                </NavLink>
                <NavLink to="/climbing">
                  <NotebookPen size={14} aria-hidden="true" /> 등반 기록
                </NavLink>
                <NavLink to="/dashboard">
                  <LayoutDashboard size={14} aria-hidden="true" /> 대시보드
                </NavLink>
                <NavLink to="/achievements">
                  <Trophy size={14} aria-hidden="true" /> 업적
                </NavLink>
                <span className="nav-group-divider" aria-hidden="true" />
                <NavLink to="/me/orders">
                  <Coins size={14} aria-hidden="true" /> 포인트
                </NavLink>
              </>
            )}
            {user ? (
              <NavLink className="nav-account" to="/me" end>
                <UserRound size={15} aria-hidden="true" /> 내 정보
              </NavLink>
            ) : (
              <>
                <NavLink to="/login">
                  <LogIn size={14} aria-hidden="true" /> 로그인
                </NavLink>
                <Link className="button button-dark button-small" to="/signup">
                  회원 가입
                  <ArrowUpRight size={16} />
                </Link>
              </>
            )}
            {user?.status === 'approved' && hasManagementAccess(user.role) && (
              <>
                <span className="nav-group-divider" aria-hidden="true" />
                <NavLink to="/admin">
                  <ShieldCheck size={14} aria-hidden="true" /> 관리
                </NavLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id="main">
        <Outlet />
      </main>
      <footer className="site-footer compact-footer">
        <span>KREWLIMBER</span>
        <span>© {new Date().getFullYear()}</span>
      </footer>
    </>
  );
}

import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter, Link, Route, Routes, Navigate} from 'react-router-dom';
import {Admin} from '@/pages/Admin';
import {Auth} from '@/pages/Auth';
import {Bingo} from '@/pages/Bingo';
import {BingoAdmin} from '@/pages/BingoAdmin';
import {AchievementHub} from '@/pages/AchievementHub';
import {Gyms} from '@/pages/Gyms';
import {Climbing} from '@/pages/Climbing';
import {Home} from '@/pages/Home';
import {Me} from '@/pages/Me';
import {Dashboard} from '@/pages/Dashboard';
import {Notices, NoticeDetail, NoticeEditor, LegacyGuideRedirect} from '@/pages/Notices';
import {Market, ProductDetail} from '@/pages/Market';
import {Meetups, MeetupCreate, MeetupPage} from '@/pages/Meetups';
import {MyOrders} from '@/pages/MyOrders';
import {ProductCreate, ProductEdit} from '@/pages/ProductCreate';
import {Layout} from '@/components/Layout';
import {Protected} from '@/components/Protected';
import {EmptyState} from '@/components/ui';
import {SessionProvider} from '@/components/SessionProvider';
import './styles.css';
import './styles/polish.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route
              index
              element={
                <Protected access="member">
                  <Home />
                </Protected>
              }
            />
            <Route
              path="gyms"
              element={
                <Protected access="member">
                  <Gyms />
                </Protected>
              }
            />
            <Route
              path="climbing"
              element={
                <Protected access="member">
                  <Climbing />
                </Protected>
              }
            />
            <Route
              path="guide"
              element={
                <Protected access="member">
                  <LegacyGuideRedirect />
                </Protected>
              }
            />
            <Route
              path="notices"
              element={
                <Protected access="member">
                  <Notices />
                </Protected>
              }
            />
            <Route
              path="notices/new"
              element={
                <Protected access="admin">
                  <NoticeEditor />
                </Protected>
              }
            />
            <Route
              path="notices/:id/edit"
              element={
                <Protected access="admin">
                  <NoticeEditor />
                </Protected>
              }
            />
            <Route
              path="notices/:id"
              element={
                <Protected access="member">
                  <NoticeDetail />
                </Protected>
              }
            />
            <Route
              path="meetups"
              element={
                <Protected access="member">
                  <Meetups />
                </Protected>
              }
            />
            <Route
              path="meetups/new"
              element={
                <Protected access="member">
                  <MeetupCreate />
                </Protected>
              }
            />
            <Route
              path="meetups/:id"
              element={
                <Protected access="member">
                  <MeetupPage />
                </Protected>
              }
            />
            <Route
              path="market"
              element={
                <Protected access="member">
                  <Market />
                </Protected>
              }
            />
            <Route
              path="market/new"
              element={
                <Protected access="admin">
                  <ProductCreate />
                </Protected>
              }
            />
            <Route
              path="market/:id/edit"
              element={
                <Protected access="admin">
                  <ProductEdit />
                </Protected>
              }
            />
            <Route
              path="market/:id"
              element={
                <Protected access="member">
                  <ProductDetail />
                </Protected>
              }
            />
            <Route
              path="me/orders"
              element={
                <Protected access="member">
                  <MyOrders />
                </Protected>
              }
            />
            <Route path="event/bingo" element={<Bingo />} />
            <Route
              path="event/bingo/admin"
              element={
                <Protected access="admin">
                  <BingoAdmin />
                </Protected>
              }
            />
            <Route path="login" element={<Auth key="login" mode="login" />} />
            <Route path="signup" element={<Auth key="signup" mode="signup" />} />
            <Route path="recover" element={<Auth key="recover" mode="recover" />} />
            <Route path="hall-of-fame" element={<Navigate replace to="/achievements?tab=hall" />} />
            <Route
              path="achievements"
              element={
                <Protected access="member">
                  <AchievementHub />
                </Protected>
              }
            />
            <Route path="members" element={<Navigate replace to="/dashboard" />} />
            <Route
              path="dashboard"
              element={
                <Protected access="member">
                  <Dashboard />
                </Protected>
              }
            />
            <Route
              path="me"
              element={
                <Protected access="user">
                  <Me />
                </Protected>
              }
            />
            <Route
              path="admin"
              element={
                <Protected access="admin">
                  <Admin />
                </Protected>
              }
            />
            <Route
              path="*"
              element={
                <div className="page-shell">
                  <EmptyState
                    title="잠깐, 루트를 벗어났어요"
                    description="찾으시는 페이지가 없거나 주소가 변경되었어요."
                  >
                    <Link to="/" className="button button-dark">
                      홈으로 돌아가기
                    </Link>
                  </EmptyState>
                </div>
              }
            />
          </Route>
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>
);

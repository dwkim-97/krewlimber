import {randomUUID} from 'node:crypto';
import type {Database} from './database';
import {transaction} from './database';

export const CLUB_GUIDE_TITLE = '크루라이머 이용 안내';
export const CLUB_GUIDE_BODY = `## 포인트 적립·환급

| 구분 | 운영 방식 |
| --- | --- |
| 모임 참여 | **1회당 1만 원 상당의 포인트 적립** |
| 적립 한도 | **횟수·금액 상한 없음** |
| 정산 방식 | 매달 정산하지 않고 **개인별 누적** |
| 환급 시점 | **본인이 원할 때** 운영진에게 요청 |

암장 이용료는 개인이 먼저 결제합니다. 단체 할인·대관 행사의 결제 방법은 운영진 안내를 따라주세요.

## 가입 안내

카카오 모든 공동체가 함께할 수 있으며, **회비를 납부해야 동호회 회원으로 인정**합니다.

1. 카카오 소속은 **마이카카오 → 동호회 → 크루라이머**에서 가입을 요청해주세요.
2. [동호회 회원가입 폼](https://forms.gle/BVd7EU4ie3LhdC6p8)을 작성해주세요.
3. 급여 공제 대상이 아닌 공동체 회원은 아래 회비 안내에 따라 자동이체를 설정해주세요.
4. **ed.el**에게 단톡방 초대 링크를 요청해주세요.

> 사이트 계정 가입과 동호회 가입 절차는 별개입니다.

## 회비

| 소속 | 납부 방식 |
| --- | --- |
| 카카오·엔터프라이즈 | 매월 **2만 원**, 개인 급여에서 공제 |
| 그 외 공동체 | 매월 **26일 · 2만 원**, 회비 계좌로 자동이체 |

매월 26일에 다음 달 활동비를 납부합니다. 회비 계좌는 운영진에게 확인해주세요. 회비 미납 시 운영상 불이익이 있을 수 있습니다.

## 함께 운동해요

### 정기모임

운영진이 주최하는 공식 일정으로, **매월 놀금(마지막 금요일)**에 진행합니다. 해당 주 투표로 장소를 정하고, **14~19시** 사이에 자유롭게 참여합니다. 희망자는 운동 후 저녁 식사에도 함께해요.

신규 회원·체험 희망자를 위한 운영진 강습은 **16시경**부터 진행합니다.

### 소모임

회원 누구나 모임을 열 수 있습니다. 단톡방 일정에서 참여를 누르고, 서로 다른 퇴근 시간을 배려해주세요.

1. **최소 전날까지** 단톡방 일정에 암장과 모임을 등록합니다.
2. 당일 참여 인원 전원이 나오도록 **단체사진**을 찍어 단톡방에 올립니다.
3. 모임 후 주최자가 [소모임 등록 폼](https://forms.gle/VhHUUyghAa2fWu5C9)을 제출합니다.

비회원 게스트도 참여할 수 있어요. 단체결제 시 주최자에게 꼭 알려주세요.

### 소모임 포인트 적립 체크

- **4명 이상** 모여야 적립 대상입니다. 4명 미만의 운동도 자유입니다.
- **최소 전날까지** 일정을 등록해주세요. 당일 등록은 적립 대상에서 제외됩니다.
- 참여자 전원이 나온 **단체사진**을 단톡방에 올려주세요.
- **소모임 등록 폼**을 제출해야 적립에 포함됩니다.

## 자주 묻는 질문

### 처음인데 잘 적응할 수 있을까요?

자유롭게 참여해서 운동하는 분위기예요. 외향적인 회원도, 내향적인 회원도 있으며 신규 회원의 적응을 돕는 제도를 운영합니다.

### 얼마나 자주 모이나요?

참여는 자유이며, 평균적으로 매주 한 번 정도 모임이 열립니다.

### 장비는 무엇을 준비하나요?

편한 운동복과 암벽화가 필요합니다. 암벽화는 개인 구매하거나 암장에서 대여할 수 있어요. 기존 안내상 대여비는 약 5천 원이며 암장별로 다를 수 있습니다.

### 입장료는 어떻게 결제하나요?

개인이 먼저 결제합니다. 모임 참여 시 1만 원 상당의 포인트를 적립하고, 누적 포인트는 원할 때 환급을 요청할 수 있습니다. 단체 할인이 적용되는 곳은 운영진 안내를 따라주세요.

## 운동 밖에서도 함께해요

- **교류전**: 비정기적으로 다른 회사와 함께 운동합니다.
- **원데이 클래스**: 입문·기술 교육 등 주제별 내부 강의입니다.
- **굿즈**: [티셔츠 구매](https://crewlink.kr/product/list.html?cate_no=1334). 후드집업과 키링은 운영진에게 문의해주세요.
- **체험 신청**: [체험·비회원 오픈채팅](https://open.kakao.com/o/glm9tAUh)

## 운영진·문의

**ed.el · ellie.00 · eddie.joon · aiden.dw · grip.song**

[기존 운영 시트 확인](https://docs.google.com/spreadsheets/d/1jR1XEkqWteiWexQyiwp0gcnVd2ZyKtceyl_htu3yliE/edit?gid=2018781381#gid=2018781381)`;
const migrationId = 'club-guide-notice-points-v1';

export async function migrateClubGuide(db: Database): Promise<void> {
  await transaction(db, async () => {
    const claimed = await db.prepare('INSERT OR IGNORE INTO contentMigrations(id) VALUES(?)').run(migrationId);
    if (Number(claimed.changes) === 0) return;
    const existing = await db
      .prepare('SELECT id,body FROM notices WHERE title=? ORDER BY pinned DESC,createdAt,id LIMIT 1')
      .get(CLUB_GUIDE_TITLE);
    const now = new Date().toISOString();
    if (existing) {
      const demoBody = `${CLUB_GUIDE_TITLE}\n\n크루가 함께 확인할 수 있도록 준비한 테스트 공지입니다.\n\n포인트 상품은 신청 시 포인트가 차감되며, 처리 전 취소하면 돌려받습니다. 모임과 수령 관련 내용은 운영진에게 문의해주세요.`;
      if (existing.body === demoBody)
        await db
          .prepare('UPDATE notices SET body=?,pinned=1,updatedAt=? WHERE id=?')
          .run(CLUB_GUIDE_BODY, now, String(existing.id));
      else await db.prepare('UPDATE notices SET pinned=1 WHERE id=?').run(String(existing.id));
    } else {
      const author = await db
        .prepare(
          "SELECT id FROM users WHERE status='approved' AND role IN ('admin','staff') ORDER BY CASE WHEN role='admin' THEN 0 ELSE 1 END,createdAt,id LIMIT 1"
        )
        .get();
      if (!author) {
        await db.prepare('DELETE FROM contentMigrations WHERE id=?').run(migrationId);
        return;
      }
      await db
        .prepare('INSERT INTO notices(id,title,body,pinned,authorId,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)')
        .run(randomUUID(), CLUB_GUIDE_TITLE, CLUB_GUIDE_BODY, 1, String(author.id), now, now);
    }
  });
}

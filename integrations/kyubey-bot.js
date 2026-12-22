/* global bot */
// 똑똑박사 v3 에디터에 전체 복사하세요. Node.js/npm을 사용하지 않습니다.
// 공동 편집 가능한 봇입니다. DB 키/관리자 토큰을 넣지 마세요. docs/kyubey.md 참고.
(function () {
  const URL = 'https://krewlimber.vercel.app/api/integrations/kyubey';
  const TOKEN = 'REPLACE_WITH_KYUBEY_WEBHOOK_TOKEN';
  const TOPICS = ['REPLACE_WITH_ROOM_ID'];
  function send(command, msg) {
    if (msg.sign !== '!' || !TOPICS.includes(String(msg.topic))) return;
    if (!msg.sendKey) {
      bot.send(msg.topic, '큐베 발신자 정보를 확인하지 못했어요.');
      return;
    }
    if (TOKEN === 'REPLACE_WITH_KYUBEY_WEBHOOK_TOKEN') {
      bot.send(msg.topic, '운영진의 큐베 연동 설정이 필요해요.');
      return;
    }
    const text = String(msg.content || '').trim();
    if (!text && command !== '내현황' && command !== '전체현황') {
      bot.send(
        msg.topic,
        command === '연결' ? '!크루연결 앱에서발급한코드' : '!완등 YYYY-MM-DD 암장명 보라1개 핑크2개'
      );
      return;
    }
    // 동일 HTTP 요청을 재시도할 때는 이 eventId와 payload를 그대로 사용합니다.
    const eventId =
      Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);
    bot.req(
      {
        url: URL,
        method: 'POST',
        headers: {Authorization: 'Bearer ' + TOKEN},
        json: {eventId: eventId, command: command, text: text, topic: String(msg.topic), sender: String(msg.sendKey)},
      },
      function (err, _res, body) {
        if (err) {
          bot.send(msg.topic, '앱에 연결하지 못했어요. 잠시 후 다시 입력해주세요.');
          return;
        }
        if (typeof body === 'string') {
          try {
            body = JSON.parse(body);
          } catch {
            body = null;
          }
        }
        const reply = body && (body.message || body.error);
        bot.send(
          msg.topic,
          typeof reply === 'string' ? reply : '앱의 응답을 확인하지 못했어요. 운영진에게 알려주세요.'
        );
      }
    );
  }
  bot.on('완등', function (msg) {
    send('완등', msg);
  });
  bot.on('내현황', function (msg) {
    send('내현황', msg);
  });
  bot.on('전체현황', function (msg) {
    send('전체현황', msg);
  });
  bot.on('크루연결', function (msg) {
    send('연결', msg);
  });
  // 설정할 방에서 확인 후 필요 없으면 이 콜백은 삭제해도 됩니다. 외부 요청은 하지 않습니다.
  bot.on('크루방번호', function (msg) {
    if (msg.sign === '!') bot.send(msg.topic, '이 방의 큐베 ID: ' + String(msg.topic));
  });
})();

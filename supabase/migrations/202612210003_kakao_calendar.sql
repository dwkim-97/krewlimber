BEGIN;

CREATE TABLE IF NOT EXISTS kakaoConnections (
 userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 kakaoId TEXT NOT NULL UNIQUE, encryptedTokens TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kakaoOAuthStates (
 stateHash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 sessionHash TEXT NOT NULL, meetupId TEXT REFERENCES meetups(id) ON DELETE CASCADE,
 expiresAt BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS kakaoOAuthStates_expiry ON kakaoOAuthStates(expiresAt);
CREATE TABLE IF NOT EXISTS kakaoAccountLeases (
 userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 operationId TEXT NOT NULL, expiresAt BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS meetupCalendarEvents (
 meetupId TEXT NOT NULL REFERENCES meetups(id) ON DELETE CASCADE,
 userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kakaoId TEXT NOT NULL, eventId TEXT, operationId TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('registered','uncertain')),
 PRIMARY KEY(meetupId,userId),
 CHECK((status='registered' AND eventId IS NOT NULL) OR (status='uncertain' AND eventId IS NULL))
);

ALTER TABLE kakaoConnections ENABLE ROW LEVEL SECURITY;
ALTER TABLE kakaoOAuthStates ENABLE ROW LEVEL SECURITY;
ALTER TABLE kakaoAccountLeases ENABLE ROW LEVEL SECURITY;
ALTER TABLE meetupCalendarEvents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE kakaoConnections,kakaoOAuthStates,kakaoAccountLeases,meetupCalendarEvents FROM anon,authenticated;

COMMIT;

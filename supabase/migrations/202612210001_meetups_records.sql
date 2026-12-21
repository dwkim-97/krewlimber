BEGIN;

CREATE TABLE IF NOT EXISTS meetups (
 id TEXT PRIMARY KEY, creatorId TEXT NOT NULL REFERENCES users(id),
 title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL CHECK(category IN ('bouldering','lead')),
 gymId TEXT NOT NULL REFERENCES gyms(id), scheduledOn TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','finished')),
 requestId TEXT NOT NULL, intentHash TEXT NOT NULL, completionHash TEXT NOT NULL DEFAULT '',
 createdAt TEXT NOT NULL, finishedAt TEXT,
 UNIQUE(creatorId,requestId)
);
CREATE INDEX IF NOT EXISTS meetups_date_category ON meetups(scheduledOn,category);
CREATE TABLE IF NOT EXISTS meetupParticipants (
 meetupId TEXT NOT NULL REFERENCES meetups(id) ON DELETE CASCADE,
 userId TEXT NOT NULL REFERENCES users(id), attended INTEGER CHECK(attended IN (0,1)),
 joinedAt TEXT NOT NULL, PRIMARY KEY(meetupId,userId)
);
CREATE TABLE IF NOT EXISTS meetupUploads (
 meetupId TEXT NOT NULL REFERENCES meetups(id) ON DELETE CASCADE,
 imageUrl TEXT NOT NULL, PRIMARY KEY(meetupId,imageUrl)
);
CREATE INDEX IF NOT EXISTS meetupParticipants_user ON meetupParticipants(userId,attended,meetupId);
CREATE INDEX IF NOT EXISTS meetups_creator ON meetups(creatorId,status,scheduledOn);
CREATE TABLE IF NOT EXISTS meetupPhotos (
 meetupId TEXT NOT NULL REFERENCES meetups(id) ON DELETE CASCADE,
 imageUrl TEXT NOT NULL, sortOrder INTEGER NOT NULL, PRIMARY KEY(meetupId,imageUrl)
);

ALTER TABLE climbingVisits ADD COLUMN meetupId TEXT REFERENCES meetups(id);
CREATE UNIQUE INDEX climbingVisits_meetup ON climbingVisits(meetupId,userId) WHERE meetupId IS NOT NULL;
ALTER TABLE meetupUploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE meetups ENABLE ROW LEVEL SECURITY;
ALTER TABLE meetupParticipants ENABLE ROW LEVEL SECURITY;
ALTER TABLE meetupPhotos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE meetups,meetupParticipants,meetupPhotos,meetupUploads FROM anon,authenticated;
COMMIT;

BEGIN;
CREATE TABLE public.kyubeyLinks(sender TEXT PRIMARY KEY,userId TEXT NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE);
CREATE TABLE public.kyubeyLinkCodes(userId TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,codeHash TEXT NOT NULL UNIQUE,expiresAt BIGINT NOT NULL);
CREATE TABLE public.kyubeyEvents(eventId TEXT PRIMARY KEY,payloadHash TEXT NOT NULL,response TEXT NOT NULL);
ALTER TABLE public.kyubeyLinks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyubeyLinkCodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyubeyEvents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.kyubeyLinks,public.kyubeyLinkCodes,public.kyubeyEvents FROM anon,authenticated;
COMMIT;

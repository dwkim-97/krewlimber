import {useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {api} from '@/apis/client';
import {ErrorNotice} from '@/components/ui';
import type {MeetupDetail} from '@/types/meetups';
export function MeetupFinish({
  meetup,
  onSaved,
  onCancel,
}: {
  meetup: MeetupDetail;
  onSaved: (meetup: MeetupDetail) => void;
  onCancel: () => void;
}) {
  const [absent, setAbsent] = useState<Set<string>>(new Set());
  const [photos, setPhotos] = useState<string[]>(meetup.uploadedPhotos);
  const [available, setAvailable] = useState<string[]>(meetup.uploadedPhotos);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget,
      files = Array.from(input.files ?? []);
    if (saving.current || files.length === 0) return;
    if (available.length + files.length > 10) {
      setError('사진은 최대 10장까지 등록할 수 있어요.');
      input.value = '';
      return;
    }
    if (
      files.some(
        file =>
          !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
          file.size === 0 ||
          file.size > 4 * 1024 * 1024
      )
    ) {
      setError('사진은 장당 4MB 이하의 JPG, PNG, WebP 파일을 선택해주세요.');
      input.value = '';
      return;
    }
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      for (const file of files) {
        const result = await api<{imageUrl: string}>(`/meetups/${meetup.id}/images`, {
          method: 'POST',
          headers: {'Content-Type': file.type},
          body: file,
        });
        setPhotos(previous => (previous.includes(result.imageUrl) ? previous : [...previous, result.imageUrl]));
        setAvailable(previous => (previous.includes(result.imageUrl) ? previous : [...previous, result.imageUrl]));
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : '사진을 업로드하지 못했습니다.');
    } finally {
      saving.current = false;
      setBusy(false);
      input.value = '';
    }
  }
  async function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await api<{meetup: MeetupDetail}>(`/meetups/${meetup.id}/finish`, {
        method: 'POST',
        body: JSON.stringify({
          attendance: meetup.participants.map(p => ({userId: p.userId, attended: !absent.has(p.userId)})),
          photos,
        }),
      });
      onSaved(result.meetup);
    } catch (error) {
      setError(error instanceof Error ? error.message : '종료하지 못했습니다.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="form-panel meetup-finish">
      <h2>참석 확인 · 종료</h2>
      <p className="market-muted">불참한 회원만 체크를 해제해주세요. 종료 후에는 수정할 수 없어요.</p>
      {error && <ErrorNotice message={error} retry={null} />}
      <form onSubmit={finish}>
        <fieldset disabled={busy}>
          <div className="meetup-attendance">
            {meetup.participants.map(p => (
              <label key={p.userId}>
                <input
                  type="checkbox"
                  checked={!absent.has(p.userId)}
                  onChange={e =>
                    setAbsent(previous => {
                      const next = new Set(previous);
                      if (e.target.checked) next.delete(p.userId);
                      else next.add(p.userId);
                      return next;
                    })
                  }
                />
                <span>{p.nickname}</span>
                <strong>{absent.has(p.userId) ? '불참' : '참석'}</strong>
              </label>
            ))}
          </div>
          <label>
            모임 사진
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={upload}
              disabled={busy || available.length >= 10}
            />
          </label>
          <small className="market-muted">최대 10장 · 장당 4MB 이하 · 업로드한 사진에서 선택</small>
          <div className="meetup-photos">
            {available.map((photo, index) => (
              <figure key={photo}>
                <img src={photo} alt={`모임 사진 ${index + 1}`} />
                <button
                  type="button"
                  className="text-button"
                  aria-pressed={photos.includes(photo)}
                  onClick={() =>
                    setPhotos(previous =>
                      previous.includes(photo) ? previous.filter(url => url !== photo) : [...previous, photo]
                    )
                  }
                >
                  사진 {index + 1} {photos.includes(photo) ? '선택 해제' : '선택'}
                </button>
              </figure>
            ))}
          </div>
          <div className="meetup-actions">
            <button className="button button-outline" type="button" onClick={onCancel}>
              닫기
            </button>
            <button className="button button-dark" disabled={busy || photos.length === 0}>
              {busy ? '저장 중…' : '종료 확정'}
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}

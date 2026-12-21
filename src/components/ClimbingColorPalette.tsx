import {useState} from 'react';
import type {GymGrade, GymGradeInput} from '@/types/climbing';
import {CLIMBING_COLORS, climbingColor} from '@/consts/climbing-colors';
import type {GradeTemplate} from '@/consts/gym-brands';
export function ClimbingColorPalette({
  grades,
  disabled,
  onSelect,
}: {
  grades: readonly GymGrade[];
  disabled: boolean;
  onSelect: (grade: GymGradeInput) => void;
}) {
  const [selected, setSelected] = useState<GradeTemplate | null>(null);
  const [position, setPosition] = useState('');
  const registered = new Set(grades.map(grade => climbingColor(grade.name)?.id));
  return (
    <>
      <div className="climbing-color-palette" role="group" aria-label="기본 난이도 색상">
        {CLIMBING_COLORS.map(({id, name, color}) => (
          <button
            key={id}
            type="button"
            className="grade-badge"
            disabled={disabled || registered.has(id) || grades.length >= 40}
            aria-label={`${name} ${registered.has(id) ? '등록됨' : '추가'}`}
            onClick={() => {
              setSelected({name, color});
              setPosition(grades.length ? '' : 'null');
            }}
          >
            <i style={{background: color}} />
            {name}
            {registered.has(id) ? ' ✓' : ' +'}
          </button>
        ))}
      </div>
      {selected && (
        <div className="grade-add">
          <label>
            {selected.name} 난이도 위치
            <select value={position} onChange={event => setPosition(event.target.value)} disabled={disabled}>
              <option value="" disabled>
                순서를 선택해주세요
              </option>
              {grades.map(grade => (
                <option key={grade.id} value={JSON.stringify(grade.id)}>
                  {grade.name}보다 한 단계 쉬움
                </option>
              ))}
              <option value="null">{grades.length ? '현재 가장 어려운 난이도보다 어려움' : '첫 난이도'}</option>
            </select>
          </label>
          <button
            type="button"
            className="button button-outline button-small"
            disabled={disabled || !position}
            onClick={() => {
              onSelect({...selected, beforeGradeId: JSON.parse(position) as string | null});
              setSelected(null);
            }}
          >
            색상 추가
          </button>
          <button type="button" className="text-button" disabled={disabled} onClick={() => setSelected(null)}>
            취소
          </button>
        </div>
      )}
    </>
  );
}

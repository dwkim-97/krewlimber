// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {ClimbingColorPalette} from '../src/components/ClimbingColorPalette';
afterEach(cleanup);
it('offers preset colors without duplicate aliases and preserves custom grade names', () => {
  const onSelect = vi.fn();
  render(
    <ClimbingColorPalette
      grades={[
        {id: 'pink', gymId: 'gym', name: '분홍색', color: '#ff00ff'},
        {id: 'v3', gymId: 'gym', name: 'V3', color: '#ff0000'},
      ]}
      disabled={false}
      onSelect={onSelect}
    />
  );
  expect(screen.getAllByRole('button')).toHaveLength(14);
  expect((screen.getByRole('button', {name: '핑크 등록됨'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', {name: '빨강 추가'}));
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('빨강 난이도 위치'), {target: {value: JSON.stringify('pink')}});
  fireEvent.click(screen.getByRole('button', {name: '색상 추가'}));
  expect(onSelect).toHaveBeenCalledWith({name: '빨강', color: '#d85c5b', beforeGradeId: 'pink'});
});
it('locks preset registration while saving and at the shared gym limit', () => {
  const {rerender} = render(<ClimbingColorPalette grades={[]} disabled onSelect={() => {}} />);
  expect(screen.getAllByRole('button').every(button => (button as HTMLButtonElement).disabled)).toBe(true);
  rerender(
    <ClimbingColorPalette
      grades={Array.from({length: 40}, (_, i) => ({id: `grade-${i}`, gymId: 'gym', name: `V${i}`, color: '#888888'}))}
      disabled={false}
      onSelect={() => {}}
    />
  );
  expect(screen.getAllByRole('button').every(button => (button as HTMLButtonElement).disabled)).toBe(true);
});

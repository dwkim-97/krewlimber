// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, expect, it} from 'vitest';
import {CompanyField} from '../src/components/CompanyField';

afterEach(cleanup);
it('keeps Korean composition confirmation separate from choosing a company', () => {
  render(<CompanyField defaultValue="" />);
  const input = screen.getByRole('combobox', {name: '소속 회사'}) as HTMLInputElement;
  fireEvent.change(input, {target: {value: '카카오페'}});
  fireEvent.keyDown(input, {key: 'Enter', isComposing: true});
  expect(input.value).toBe('카카오페');
  expect(screen.getByRole('listbox')).toBeTruthy();
  fireEvent.keyDown(input, {key: 'Enter', keyCode: 229});
  expect(input.value).toBe('카카오페');
  fireEvent.keyDown(input, {key: 'Enter'});
  expect(input.value).toBe('카카오페이');
  expect(screen.queryByRole('listbox')).toBeNull();
});
it('searches the provided companies and selects a result with the keyboard or pointer', () => {
  render(<CompanyField defaultValue="" />);
  const input = screen.getByRole('combobox', {name: '소속 회사'}) as HTMLInputElement;
  expect(input.required).toBe(true);
  fireEvent.focus(input);
  expect(screen.getAllByRole('option')).toHaveLength(26);
  fireEvent.change(input, {target: {value: '카카오페이'}});
  expect(screen.getAllByRole('option')).toHaveLength(3);
  fireEvent.keyDown(input, {key: 'ArrowDown'});
  fireEvent.keyDown(input, {key: 'Enter'});
  expect(input.value).toBe('카카오페이증권');
  expect(input.checkValidity()).toBe(true);
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.change(input, {target: {value: '없는 회사'}});
  expect(input.checkValidity()).toBe(false);
  expect(screen.getByText('일치하는 회사가 없어요.')).toBeTruthy();
  fireEvent.change(input, {target: {value: '엔터프라이즈'}});
  fireEvent.click(screen.getByRole('option', {name: '카카오엔터프라이즈'}));
  expect(input.value).toBe('카카오엔터프라이즈');
  expect(input.checkValidity()).toBe(true);
  fireEvent.focus(input);
  fireEvent.keyDown(input, {key: 'Escape'});
  expect(screen.queryByRole('listbox')).toBeNull();
});

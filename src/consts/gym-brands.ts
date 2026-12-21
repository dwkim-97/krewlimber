import {climbingColor} from './climbing-colors';
export interface GradeTemplate {
  name: string;
  color: string;
}
export const GYM_BRANDS = [
  {
    id: 'theclimb',
    name: '더클라임',
    accent: '#4e85c7',
    names: ['흰색', '노랑', '주황', '초록', '파랑', '빨강', '핑크', '보라', '회색', '갈색', '검정'],
  },
  {
    id: 'climbingpark',
    name: '클라이밍파크',
    accent: '#d85c5b',
    names: ['노랑', '핑크', '파랑', '빨강', '보라', '갈색', '회색', '검정', '흰색'],
  },
  {
    id: 'sonsangwon',
    name: '손상원클라이밍',
    accent: '#8b63b5',
    names: ['흰색', '노랑', '초록', '파랑', '빨강', '검정', '회색', '갈색', '핑크', '보라'],
  },
  {
    id: 'seoulforest',
    name: '서울숲클라이밍',
    accent: '#477e65',
    names: ['빨강', '주황', '노랑', '초록', '파랑', '남색', '보라', '갈색', '검정', '핑크'],
  },
].map(b => ({
  ...b,
  grades: b.names.map(name => ({name, color: climbingColor(name)!.color})),
}));
export function gymBrand(name: string) {
  const normalized = name.replace(/\s+/g, '');
  return GYM_BRANDS.find(b => normalized.startsWith(b.name));
}
export function copyGrades(grades: readonly GradeTemplate[]): GradeTemplate[] {
  return grades.map(({name, color}) => ({name, color}));
}

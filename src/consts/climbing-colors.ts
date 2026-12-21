export const CLIMBING_COLORS = [
  {id: 'white', name: '흰색', color: '#f9f9f7', aliases: ['하양', '하얀색', '화이트', 'white']},
  {id: 'yellow', name: '노랑', color: '#f4d83d', aliases: ['노란색', '노랑색', '옐로', '옐로우', 'yellow']},
  {id: 'orange', name: '주황', color: '#ef923e', aliases: ['주황색', '오렌지', 'orange']},
  {id: 'lime', name: '연두', color: '#a3cd50', aliases: ['연두색', '라임', 'lime', 'lightgreen']},
  {id: 'green', name: '초록', color: '#47a76c', aliases: ['초록색', '녹색', '그린', 'green']},
  {id: 'sky', name: '하늘', color: '#80ccec', aliases: ['하늘색', '스카이', 'sky', 'skyblue', 'lightblue']},
  {id: 'blue', name: '파랑', color: '#4e85c7', aliases: ['파란색', '파랑색', '청색', '블루', 'blue']},
  {id: 'navy', name: '남색', color: '#304b79', aliases: ['네이비', 'navy', 'indigo']},
  {id: 'red', name: '빨강', color: '#d85c5b', aliases: ['빨간색', '빨강색', '적색', '레드', 'red']},
  {id: 'pink', name: '핑크', color: '#de88b0', aliases: ['핑크색', '분홍', '분홍색', 'pink']},
  {id: 'purple', name: '보라', color: '#8b63b5', aliases: ['보라색', '퍼플', 'purple', 'violet']},
  {id: 'gray', name: '회색', color: '#8e949e', aliases: ['그레이', 'gray', 'grey']},
  {id: 'brown', name: '갈색', color: '#8c6349', aliases: ['브라운', 'brown']},
  {id: 'black', name: '검정', color: '#303238', aliases: ['검정색', '검은색', '블랙', 'black']},
] as const;
function normalize(name: string) {
  return name.replace(/[\s_-]/g, '').toLowerCase();
}
export function climbingColor(name: string) {
  const normalized = normalize(name);
  return CLIMBING_COLORS.find(c => [c.name, ...c.aliases].some(alias => normalize(alias) === normalized));
}

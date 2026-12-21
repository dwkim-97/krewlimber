import {ChevronDown} from 'lucide-react';
import {useId, useRef, useState} from 'react';
import {KAKAO_COMPANIES} from '@/consts/companies';
import '@/styles/company.css';

export function CompanyField({defaultValue}: {defaultValue: string}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = KAKAO_COMPANIES.filter(company => company.toLowerCase().includes(query.trim().toLowerCase()));
  function select(company: string) {
    setQuery(company);
    setActive(0);
    setOpen(false);
    input.current?.setCustomValidity('');
  }
  return (
    <div className="company-field">
      <label htmlFor={id}>소속 회사</label>
      <div className="company-select">
        <input
          ref={input}
          id={id}
          name="company"
          value={query}
          placeholder="회사 검색 및 선택"
          required
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? `${id}-options` : undefined}
          aria-activedescendant={open && matches.length ? `${id}-option-${active}` : undefined}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={event => {
            const field = event.currentTarget;
            setQuery(field.value);
            setActive(0);
            setOpen(true);
            field.setCustomValidity(
              !field.value || KAKAO_COMPANIES.some(company => company === field.value)
                ? ''
                : '목록에서 소속 회사를 선택해주세요.'
            );
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            if (event.key === 'Escape') {
              setOpen(false);
              return;
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setOpen(true);
              setActive(index =>
                Math.max(0, Math.min(matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))
              );
            } else if (event.key === 'Enter' && open && matches[active]) {
              event.preventDefault();
              select(matches[active]);
            }
          }}
        />
        <ChevronDown size={16} aria-hidden="true" />
        {open && (
          <ul id={`${id}-options`} className="company-options" role="listbox" aria-label="소속 회사 선택">
            {matches.length ? (
              matches.map((company, index) => (
                <li
                  key={company}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-selected={index === active}
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => select(company)}
                >
                  {company}
                </li>
              ))
            ) : (
              <li role="presentation" className="company-no-results">
                일치하는 회사가 없어요.
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, type MouseEvent, type ReactNode, useEffect, useOptimistic, useRef, useTransition } from "react";
import { subjectTheme } from "../../components/ui/entry-cards";
import { Icon } from "../../components/ui/icon";
import { type CatalogQuery, dictionaryHref, dictionaryPath, readDictionaryQuery } from "../../lib/dictionary-query";

const sortLabels = { word_asc: "A–Z", word_desc: "Z–A" } as const;
const allSubjects = "Tất cả chủ đề";
const selectedSubject = "Chủ đề đã chọn";

function plainClick(event: MouseEvent<HTMLAnchorElement>) {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
}

export function CatalogPageLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const router = useRouter();
  return <a className={className} href={href} onClick={(event) => {
    if (!plainClick(event)) return;
    event.preventDefault();
    router.push(href);
  }}>{children}</a>;
}

function SelectChevron() {
  return <svg className="select-chevron" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>;
}

export function CatalogToolbar({ query, categories, total }: {
  query: CatalogQuery; categories: { id: string; name: string }[] | null; total?: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filters, setFilters] = useOptimistic(query);
  const search = useRef<HTMLInputElement>(null);
  const categorySelect = useRef<HTMLSelectElement>(null);
  const sortSelect = useRef<HTMLSelectElement>(null);
  const subject = categories?.find(category => category.id === filters.categoryId);

  useEffect(() => {
    if (search.current) search.current.value = filters.search ?? "";
    if (categorySelect.current) categorySelect.current.value = filters.categoryId ?? "";
    if (sortSelect.current) sortSelect.current.value = filters.sort ?? "";
  }, [filters]);

  function navigate(next: CatalogQuery) {
    const href = dictionaryHref(next);
    if (search.current) search.current.value = next.search ?? "";
    startTransition(() => {
      setFilters(next);
      router.push(href, { scroll: false });
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(readDictionaryQuery(Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>));
  }

  function follow(event: MouseEvent<HTMLAnchorElement>, next: CatalogQuery) {
    if (!plainClick(event)) return;
    event.preventDefault();
    navigate(next);
  }

  const chips = [
    filters.search && { name: filters.search, label: "Từ khóa", next: { ...filters, search: undefined, page: 1 } },
    filters.categoryId && { name: subject?.name ?? selectedSubject, label: "Chủ đề", next: { ...filters, categoryId: undefined, page: 1 } },
    filters.sort && { name: sortLabels[filters.sort], label: "Sắp xếp", next: { ...filters, sort: undefined, page: 1 } },
  ].filter(Boolean);

  return <div className="catalog-toolbar">
    <search aria-label="Tra cứu ký hiệu">
      <form className="find-form" action={dictionaryPath} method="get" onSubmit={submit}>
        <div className="search-field">
          <label htmlFor="search">Từ cần tra</label>
          <div className="search-box"><Icon name="search" />
            <input ref={search} id="search" name="search" type="search" maxLength={200}
              placeholder="Ví dụ: xin chào" defaultValue={filters.search ?? ""} />
          </div>
        </div>
        <div className="category-field">
          <label htmlFor="category">Chủ đề</label>
          <div className="select-wrap">
            <select ref={categorySelect} id="category" name="categoryId" defaultValue={filters.categoryId ?? ""}>
              <option value="">{allSubjects}</option>
              {categories?.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              {filters.categoryId && !subject && <option value={filters.categoryId}>{selectedSubject}</option>}
            </select>
            <SelectChevron />
          </div>
        </div>
        <div className="sort-field">
          <label htmlFor="sort">Sắp xếp</label>
          <div className="select-wrap">
            <select ref={sortSelect} id="sort" name="sort" defaultValue={filters.sort ?? ""}>
              <option value="">Cơ bản trước</option><option value="word_asc">A–Z</option><option value="word_desc">Z–A</option>
            </select>
            <SelectChevron />
          </div>
        </div>
        <button className="button primary" type="submit">Tìm kiếm</button>
      </form>
    </search>
    {!categories && <p className="category-notice">Chưa tải được danh sách chủ đề. Bạn vẫn có thể tìm theo từ.</p>}
    <div className="toolbar-status">
      {!!chips.length && <ul className="active-filters" aria-label="Bộ lọc đang dùng">
        {chips.map(chip => chip && <li key={chip.label}>
          <a href={dictionaryHref(chip.next)} onClick={event => follow(event, chip.next)} aria-label={`Bỏ ${chip.label.toLocaleLowerCase("vi")}: ${chip.name}`}>
            <span>{chip.name}</span><span aria-hidden="true">×</span>
          </a>
        </li>)}
      </ul>}
      {!!chips.length && <a className="clear-filters" href={dictionaryPath} onClick={event => follow(event, { page: 1 })}>Xóa bộ lọc</a>}
      <p className="catalog-feedback" role="status">{pending ? "Đang cập nhật…" : total === undefined ? "" : `${total.toLocaleString("vi-VN")} mục từ`}</p>
    </div>
    {!!categories?.length && <nav className="subject-bar" aria-label="Chủ đề ký hiệu">
      <div className="subject-list">
        {[{ id: undefined, name: allSubjects }, ...categories].map(category => {
          const { icon } = subjectTheme(category.name);
          const next = { ...filters, categoryId: category.id, page: 1 };
          return <a key={category.id ?? "all"} className="subject-chip"
            href={dictionaryHref(next)} onClick={event => follow(event, next)}
            aria-current={filters.categoryId === category.id ? "true" : undefined}>
            <Icon name={category.id ? icon : "layers"} />{category.name}
          </a>;
        })}
      </div>
    </nav>}
  </div>;
}

'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api } from './admin-api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export default function AdminRecords<Row>({ path, children }: {
  path: string;
  children: (rows: Row[], reload: () => Promise<void>) => ReactNode;
}) {
  const [rows, setRows] = useState<Row[]>();
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setRows(await api<Row[]>(path));
    setError('');
  }, [path]);

  useEffect(() => {
    let active = true;
    void api<Row[]>(path).then((data) => {
      if (active) setRows(data);
    }).catch((err: unknown) => {
      if (active) setError(err instanceof Error ? err.message : 'Không tải được dữ liệu');
    });
    return () => { active = false; };
  }, [path]);

  function retry() {
    void reload().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu');
    });
  }

  if (error) {
    return (
      <Card className="tw:p-4"><div className="error tw:m-0" role="alert">
        {error} <Button type="button" size="sm" variant="outline" className="tw:ml-2" onClick={retry}>Tải lại</Button>
      </div></Card>
    );
  }
  if (!rows) return <Card><p className="empty tw:m-0" role="status">Đang tải dữ liệu…</p></Card>;
  return children(rows, reload);
}

import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { Modal } from '@/components/ui';

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 20));
}

describe('Modal autofocus', () => {
  it('prefers the data-autofocus control over an earlier select and does not steal focus on parent re-render', async () => {
    const content = () => [
      React.createElement('select', { id: 'group', key: 'g' }, React.createElement('option', { value: 'a' }, 'A')),
      React.createElement('input', { id: 'name', key: 'n', 'data-autofocus': true } as React.InputHTMLAttributes<HTMLInputElement>),
    ];
    const { rerender } = render(
      React.createElement(Modal, { open: true, onClose: () => {}, title: '新建价目项目', children: content() }),
    );
    await flush();
    expect(document.activeElement?.id).toBe('name');

    // 父组件重渲染时 onClose 是新函数（如价目表每秒刷新状态）：焦点不应被重新拉回下拉框
    const other = document.createElement('button');
    document.body.appendChild(other);
    other.focus();
    rerender(
      React.createElement(Modal, { open: true, onClose: () => {}, title: '新建价目项目', children: content() }),
    );
    await flush();
    expect(document.activeElement).toBe(other);
    other.remove();
  });
});

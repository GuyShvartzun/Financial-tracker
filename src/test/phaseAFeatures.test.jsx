import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ToastProvider } from '../context/ToastContext';
import { PrivacyContext } from '../context/PrivacyContext';
import BudgetItemEditor from '../components/budget/BudgetItemEditor';
import FinancialTaskList from '../components/tasks/FinancialTaskList';
import PwaStatusBar from '../components/common/PwaStatusBar';

function renderWithProviders(ui) {
  return render(
    <PrivacyContext.Provider value={{ isPrivacyMode: false, setIsPrivacyMode: () => {} }}>
      <ToastProvider>{ui}</ToastProvider>
    </PrivacyContext.Provider>
  );
}

describe('Phase A: Undo Toast Actions & PWA Status Bar', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('restores a deleted budget item when clicking Undo (בטל) in toast', () => {
    const items = [
      { id: 'b1', name: 'שכירות', amount: 5000, currency: 'ILS', frequency: 'monthly' },
      { id: 'b2', name: 'אינטרנט', amount: 120, currency: 'ILS', frequency: 'monthly' }
    ];
    const onChange = vi.fn();

    renderWithProviders(
      <BudgetItemEditor
        title="הוצאות קבועות"
        categoryKey="fixedExpenses"
        items={items}
        color="border-red-200"
        onChange={onChange}
      />
    );

    const deleteBtns = screen.getAllByTitle('מחק סעיף');
    fireEvent.click(deleteBtns[1]); // delete אינטרנט

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toHaveLength(1);

    // Undo toast appears
    expect(screen.getByText(/הסעיף "אינטרנט" נמחק/)).toBeInTheDocument();
    const undoBtn = screen.getByRole('button', { name: /בטל/i });
    fireEvent.click(undoBtn);

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange.mock.calls[1][0]).toEqual(items);
  });

  it('restores a deleted task when clicking Undo (בטל) in toast', () => {
    const tasks = [
      { id: 't1', title: 'לבדוק דמי ניהול', completed: false, priority: 'high' }
    ];
    const onUpdateTasks = vi.fn();

    renderWithProviders(
      <FinancialTaskList
        tasks={tasks}
        onUpdateTasks={onUpdateTasks}
        users={[{ uid: 'u1', displayName: 'גיא' }]}
        selectedMonth="08/2026"
      />
    );

    fireEvent.click(screen.getByTitle('מחק משימה'));
    expect(onUpdateTasks).toHaveBeenCalledWith([]);
    expect(screen.getByText(/המשימה "לבדוק דמי ניהול" נמחקה/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /בטל/i }));
    expect(onUpdateTasks).toHaveBeenLastCalledWith(tasks);
  });

  it('displays offline status banner and handles Android PWA install prompt cleanly', async () => {
    render(<PwaStatusBar />);

    // Simulate going offline
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(/מצב לא מקוון/)).toBeInTheDocument();

    // Simulate coming back online
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByText(/מצב לא מקוון/)).not.toBeInTheDocument();

    // Simulate beforeinstallprompt event
    const promptMock = vi.fn();
    const installEvent = new Event('beforeinstallprompt');
    installEvent.prompt = promptMock;
    installEvent.userChoice = Promise.resolve({ outcome: 'accepted' });

    act(() => {
      window.dispatchEvent(installEvent);
    });

    const installBtn = screen.getByRole('button', { name: /התקן אפליקציה/i });
    expect(installBtn).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(installBtn);
    });
    expect(promptMock).toHaveBeenCalledTimes(1);
  });
});

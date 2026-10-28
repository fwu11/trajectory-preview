import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react';
import clsx from 'clsx';
import './TrajectorySidebar.css';

const TrajectorySidebar = ({
  trajectories, selectedIndex, onSelect, isOpen, onToggle,
  evaluation = false, sourceLabel = '', onRefresh, refreshing = false, indexError = '',
  placement = 'main',
}) => {
  const [query, setQuery] = useState('');
  const entries = useMemo(() => trajectories.map((trajectory, index) => ({
    trajectory,
    index,
    name: trajectory.displayName || trajectory.instance_id || 'Trajectory ' + (index + 1),
    turnCount: trajectory.messages?.filter(message => message.role === 'assistant').length || 0,
  })), [trajectories]);
  const visible = entries.filter(entry => (
    entry.name + ' ' + (entry.trajectory.path || '')
  ).toLowerCase().includes(query.trim().toLowerCase()));
  const selectedPosition = visible.findIndex(entry => entry.index === selectedIndex);
  const previous = selectedPosition > 0 ? visible[selectedPosition - 1] : null;
  const next = selectedPosition < 0 ? visible[0] : visible[selectedPosition + 1];

  return (
    <div className={'sidebar-host sidebar-host--' + placement}
      onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
      <button
        className={clsx('sidebar-toggle', isOpen && 'sidebar-toggle--open')}
        onClick={onToggle}
        aria-label={isOpen ? 'Close sidebar' : 'Open sidebar'}
        title={isOpen ? 'Close sidebar' : 'Open sidebar'}
      >
        {isOpen ? <ChevronLeft size="1.25rem" /> : <ChevronRight size="1.25rem" />}
      </button>
      <aside className={clsx('trajectory-sidebar', isOpen && 'trajectory-sidebar--open')}
        aria-label={evaluation ? '测评轨迹列表' : 'Trajectory list'} inert={!isOpen}>
        <div className="sidebar-header">
          <h2>{evaluation ? '测评轨迹' : 'Trajectories'}</h2>
          <span className="sidebar-count">{trajectories.length}</span>
          {onRefresh && (
            <button className="sidebar-refresh" onClick={onRefresh} disabled={refreshing}
              aria-label="刷新轨迹列表" title="刷新轨迹列表">
              <RefreshCw size="1rem" className={refreshing ? 'is-spinning' : ''} />
            </button>
          )}
        </div>
        {sourceLabel && <div className="sidebar-source" title={sourceLabel}>{sourceLabel}</div>}
        <div className="sidebar-controls">
          <label className="sidebar-search">
            <Search size="1rem" aria-hidden="true" />
            <input value={query} onChange={event => setQuery(event.target.value)}
              aria-label={evaluation ? '搜索任务、运行名或路径' : 'Search trajectories'}
              placeholder={evaluation ? '搜索任务、运行名或路径' : 'Search trajectories'} />
          </label>
          <div className="sidebar-navigation">
            <button disabled={!previous} onClick={() => onSelect(previous.index)}
              aria-label={evaluation ? '上一条轨迹' : 'Previous trajectory'}>
              <ChevronLeft size="1rem" />{evaluation ? '上一条' : 'Previous'}
            </button>
            <span>{selectedPosition < 0 ? '—' : selectedPosition + 1} / {visible.length}</span>
            <button disabled={!next} onClick={() => onSelect(next.index)}
              aria-label={evaluation ? '下一条轨迹' : 'Next trajectory'}>
              {evaluation ? '下一条' : 'Next'}<ChevronRight size="1rem" />
            </button>
          </div>
        </div>
        {indexError && <p className="sidebar-error" role="alert">{indexError}</p>}
        <div className="sidebar-list">
          {visible.map(({ trajectory, index, name, turnCount }) => (
            <button key={trajectory.path || index}
              className={clsx('sidebar-item', selectedIndex === index && 'sidebar-item--active')}
              aria-current={selectedIndex === index ? 'true' : undefined}
              title={trajectory.path || name}
              onClick={() => onSelect(index)}>
              <div className="sidebar-item-id">{name}</div>
              <div className="sidebar-item-meta">
                {evaluation ? (
                  <>
                    <span className={'trajectory-variant trajectory-variant--' + trajectory.variant}>
                      {trajectory.variant === 'recovered' ? '恢复' : '原始'}
                    </span>
                    <span className="sidebar-item-path">{trajectory.path}</span>
                  </>
                ) : turnCount + ' turns'}
              </div>
            </button>
          ))}
          {visible.length === 0 && <p className="sidebar-empty">
            {trajectories.length === 0 ? '未找到轨迹文件' : '没有匹配的轨迹'}
          </p>}
        </div>
      </aside>
    </div>
  );
};

export default TrajectorySidebar;

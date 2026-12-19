import {test,expect} from "vitest";
import {render,screen} from '@testing-library/react';
import {DailyChart,Breakdown,duration} from './OverviewCharts';
test('distinguishes absent timing data from a genuine zero interval',()=>{
 expect(duration({samples:0,mean_seconds:null})).toBe('—');
 expect(duration({samples:1,mean_seconds:0})).toBe('0 s');
 expect(duration({samples:2,mean_seconds:120})).toBe('2.0 min');
});
test('shows exact counts and empty state without inventing activity',()=>{
 render(<DailyChart daily={[{date:'2026-01-01',created:0,resolved:0}]}/>);
 expect(screen.getByText('No emergency events recorded in this period.')).toBeTruthy();
 expect(screen.getByText('2026-01-01')).toBeTruthy();
});
test('breakdowns use recorded values',()=>{
 render(<Breakdown title="Severity" values={{critical:3,low:1}}/>);
 expect(screen.getByText('Critical')).toBeTruthy();
 expect(screen.getByText('3')).toBeTruthy();
});

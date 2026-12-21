export interface KakaoStatus {
  configured: boolean;
  calendarEnabled: boolean;
  connected: boolean;
  calendarGranted: boolean;
}

export interface CalendarAction {
  status: 'registered' | 'removed' | 'failed' | 'uncertain';
  message: string;
}

export interface MeetupCalendarStatus extends KakaoStatus {
  eventStatus: 'registered' | 'uncertain' | null;
}

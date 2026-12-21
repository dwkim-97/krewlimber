import type {GymGrade, Visit} from './climbing';
export type MeetupCategory = 'bouldering' | 'lead';
export interface Meetup {
  id: string;
  creatorId: string;
  creatorName: string;
  title: string;
  description: string;
  category: MeetupCategory;
  gymId: string;
  gymName: string;
  scheduledOn: string;
  status: 'open' | 'finished';
  participantCount: number;
  joined: boolean;
  createdAt: string;
}
export interface MeetupParticipant {
  userId: string;
  nickname: string;
  attended: boolean | null;
}
export interface MeetupDetail extends Meetup {
  participants: MeetupParticipant[];
  photos: string[];
  uploadedPhotos: string[];
  grades: GymGrade[];
  myVisit: Visit | null;
}

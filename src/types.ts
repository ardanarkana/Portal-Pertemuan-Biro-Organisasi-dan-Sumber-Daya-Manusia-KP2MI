export type NarasumberType = 'honorarium' | 'non_honorarium';
export type MeetingStatus = 'terjadwal' | 'berlangsung' | 'selesai';
export type AttendanceRole = 'narasumber' | 'peserta';
export type OperatorRole = 'admin' | 'operator';

export interface Meeting {
  id: string;
  title: string;
  description: string;
  meeting_date: string;
  start_time: string;
  end_time: string;
  zoom_link: string;
  live_embed_url: string;
  meeting_id_text: string;
  passcode: string;
  host_unit: string;
  /** Returned only on authenticated operator endpoints */
  narasumber_type?: NarasumberType;
  /** Neutral flag for public form rendering without exposing honorarium status */
  requires_bank_info?: boolean;
  status: MeetingStatus;
  is_attendance_open: number;
  minutes_notes: string;
  summary_text: string;
  summary_generated_at: string;
  minutes_doc_name: string;
  minutes_doc_mime: string;
  has_minutes_doc?: boolean;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  total_attendees?: number;
  narasumber_count?: number;
  peserta_count?: number;
}

export interface AttendanceRecord {
  id: string;
  meeting_id: string;
  meeting_title?: string;
  meeting_date?: string;
  role_type: AttendanceRole;
  narasumber_category: NarasumberType | null;
  full_name: string;
  institution: string;
  unit_kerja: string;
  position: string;
  rank: string;
  bank_name: string;
  bank_account: string;
  npwp: string;
  email: string;
  signature_data: string;
  submitted_at: string;
}

export interface OperatorProfile {
  id: number;
  username: string;
  full_name: string;
  unit_kerja: string;
  role: OperatorRole;
  created_at: string;
}

export interface LoginResponse {
  token: string;
  operator: OperatorProfile;
}

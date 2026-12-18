import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, delay, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import { TeamRole, TeamStatus, Teammate, TeammateRecord, TeammatesPage } from '../models/team.model';

@Injectable({ providedIn: 'root' })
export class TeamsService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/v1/users`;

  // GET /v1/users/teammates — filter keys: search, user_type, status,
  // invite ("pending" → not yet accepted), limit, skip
  getTeammates(filter: Record<string, string | number> = {}): Observable<TeammatesPage> {
    let params = new HttpParams();
    Object.entries(filter).forEach(([key, value]) => {
      params = params.set(key, String(value));
    });

    return this.http
      .get<ApiResponse<TeammateRecord[]>>(`${this.baseUrl}/teammates`, { params })
      .pipe(
        // minimum 300ms so the table skeleton is always visible even on fast responses
        delay(300),
        map(res => {
          const pager = (res.metadata ?? {}) as { total?: number; limit?: number; skip?: number };
          return {
            items: (res.data ?? []).map(toTeammate),
            total: pager.total ?? 0,
            limit: pager.limit ?? 0,
            skip: pager.skip ?? 0,
          };
        })
      );
  }

  // POST /v1/users/teammates/invite — emails a 48h accept link
  inviteTeammate(payload: { email: string; fullName: string; role: TeamRole }): Observable<Teammate> {
    const body = { email: payload.email, full_name: payload.fullName, user_type: payload.role };
    return this.http
      .post<ApiResponse<TeammateRecord>>(`${this.baseUrl}/teammates/invite`, body)
      .pipe(map(res => toTeammate(res.data ?? {} as TeammateRecord)));
  }

  // POST /v1/users/teammates/{id}/resend-invite — only valid while unverified
  resendInvite(id: string): Observable<Teammate> {
    return this.http
      .post<ApiResponse<TeammateRecord>>(`${this.baseUrl}/teammates/${id}/resend-invite`, {})
      .pipe(map(res => toTeammate(res.data ?? {} as TeammateRecord)));
  }

  // POST /v1/users/accept-invite/{key} — public; sets password + verifies the account
  acceptInvite(key: string, payload: { fullName?: string; password: string }): Observable<Teammate> {
    const body = { full_name: payload.fullName, password: payload.password };
    return this.http
      .post<ApiResponse<TeammateRecord>>(`${this.baseUrl}/accept-invite/${key}`, body)
      .pipe(map(res => toTeammate(res.data ?? {} as TeammateRecord)));
  }

  // PATCH /v1/users/teammates/{id}/role — OWNER is not assignable
  updateRole(id: string, role: TeamRole): Observable<Teammate> {
    return this.http
      .patch<ApiResponse<TeammateRecord>>(`${this.baseUrl}/teammates/${id}/role`, { user_type: role })
      .pipe(map(res => toTeammate(res.data ?? {} as TeammateRecord)));
  }

  // PATCH /v1/users/teammates/{id}/status — ACTIVE or DEACTIVATED
  updateStatus(id: string, status: TeamStatus): Observable<Teammate> {
    return this.http
      .patch<ApiResponse<TeammateRecord>>(`${this.baseUrl}/teammates/${id}/status`, { status })
      .pipe(map(res => toTeammate(res.data ?? {} as TeammateRecord)));
  }

  // DELETE /v1/users/teammates/{id} — soft delete; pending invites die with it
  removeTeammate(id: string): Observable<void> {
    return this.http
      .delete<ApiResponse<null>>(`${this.baseUrl}/teammates/${id}`)
      .pipe(map(() => void 0));
  }
}

// backend document → frontend view model
function toTeammate(record: TeammateRecord): Teammate {
  return {
    id: record._id,
    name: record.full_name ?? '',
    email: record.email ?? '',
    role: record.user_type ?? 'VIEWER',
    status: record.status ?? 'ACTIVE',
    verified: record.verified ?? false,
    createdAt: record.created_at,
    lastLogin: record.last_login,
  };
}

import { Component, OnInit, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { MenuModule } from 'primeng/menu';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { SkeletonModule } from 'primeng/skeleton';
import { SelectModule } from 'primeng/select';
import { BadgeModule } from 'primeng/badge';
import { ConfirmationService, MenuItem, MessageService } from 'primeng/api';
import { Subject, debounceTime } from 'rxjs';
import { TEAM_ROLES, TeamRole, Teammate, roleLabel } from '../../../core/models/team.model';
import { TeamsService } from '../../../core/services/teams.service';
import { AuthService } from '../../../core/services/auth.service';
import { PageHeaderComponent } from '../../../core/layout/page-header/page-header.component';
import { InviteTeammateModalComponent } from '../components/invite-teammate-modal/invite-teammate-modal.component';
import { ChangeRoleModalComponent } from '../components/change-role-modal/change-role-modal.component';

@Component({
  selector: 'app-team-list',
  imports: [
    CommonModule, FormsModule,
    TableModule, ButtonModule, IconFieldModule, InputIconModule, InputTextModule, MenuModule,
    PaginatorModule, SkeletonModule, SelectModule, BadgeModule,
    PageHeaderComponent, InviteTeammateModalComponent, ChangeRoleModalComponent
  ],
  templateUrl: './team-list.component.html'
})
export class TeamListComponent implements OnInit {
  teammates: Teammate[] = [];
  teammateTotal = 0;
  loading = true;
  searchTerm = '';
  roleFilter: TeamRole | '' = '';
  statusFilter: '' | 'ACTIVE' | 'DEACTIVATED' | 'PENDING' = '';
  pageSize = 10;
  first = 0;
  skeletonRows: Teammate[] = new Array(10).fill({} as Teammate);
  selectedTeammate: Teammate | null = null;
  showInviteModal = false;
  changingRole: Teammate | null = null;

  readonly roleOptions = [{ label: 'All roles', value: '' }, ...TEAM_ROLES];
  readonly statusOptions = [
    { label: 'All statuses', value: '' },
    { label: 'Active', value: 'ACTIVE' },
    { label: 'Deactivated', value: 'DEACTIVATED' },
    { label: 'Pending invite', value: 'PENDING' },
  ];

  private authService = inject(AuthService);
  private teamsService = inject(TeamsService);
  private confirmationService = inject(ConfirmationService);
  private messageService = inject(MessageService);

  private searchChanged = new Subject<void>();

  // management actions are writer-role only (OWNER / ADMIN); the backend
  // enforces the same rule — this just keeps the UI honest
  readonly canManage = computed(() => {
    const role = this.authService.currentUser()?.user_type;
    return role === 'OWNER' || role === 'ADMIN';
  });

  readonly isSelf = (t: Teammate) => t.id === this.authService.currentUser()?._id;

  menuItems: MenuItem[] = [];

  ngOnInit(): void {
    this.loadTeammates();
    this.searchChanged.pipe(debounceTime(350)).subscribe(() => {
      this.first = 0;
      this.loadTeammates();
    });
  }

  loadTeammates(): void {
    this.loading = true;
    const term = this.searchTerm.trim();
    this.teamsService
      .getTeammates({
        limit: this.pageSize,
        skip: this.first,
        ...(term ? { search: term } : {}),
        ...(this.roleFilter ? { user_type: this.roleFilter } : {}),
        ...(this.statusFilter === 'PENDING'
          ? { invite: 'pending' }
          : this.statusFilter ? { status: this.statusFilter } : {}),
      })
      .subscribe({
        next: (page) => {
          this.teammates = page.items;
          this.teammateTotal = page.total;
          this.loading = false;
        },
        error: (err) => {
          this.loading = false;
          this.showError(err, 'Unable to load team');
        }
      });
  }

  onSearch(): void {
    this.searchChanged.next();
  }

  onFilterChange(): void {
    this.first = 0;
    this.loadTeammates();
  }

  onPageChange(event: PaginatorState): void {
    this.first = event.first ?? 0;
    this.loadTeammates();
  }

  openMenu(event: Event, menu: { toggle: (e: Event) => void }, teammate: Teammate): void {
    this.selectedTeammate = teammate;
    this.menuItems = this.buildMenu(teammate);
    menu.toggle(event);
  }

  private buildMenu(t: Teammate): MenuItem[] {
    const items: MenuItem[] = [];
    if (!t.verified) {
      items.push(
        { label: 'Resend invite', icon: 'pi pi-send', command: () => this.resendInvite(t) },
        { label: 'Cancel invite', icon: 'pi pi-times', command: () => this.requestRemove(t) },
      );
    }
    if (t.role !== 'OWNER') {
      items.push({ label: 'Change role', icon: 'pi pi-user-edit', command: () => (this.changingRole = t) });
      items.push({
        label: t.status === 'ACTIVE' ? 'Deactivate' : 'Activate',
        icon: 'pi pi-power-off',
        command: () => this.requestToggleStatus(t),
      });
      if (t.verified) {
        items.push({ label: 'Remove from team', icon: 'pi pi-trash', command: () => this.requestRemove(t) });
      }
    }
    return items;
  }

  resendInvite(t: Teammate): void {
    this.teamsService.resendInvite(t.id).subscribe({
      next: () => this.messageService.add({
        severity: 'success',
        summary: 'Invite resent',
        detail: `A new invite link was sent to ${t.email}.`
      }),
      error: (err) => this.showError(err, 'Unable to resend invite')
    });
  }

  requestToggleStatus(t: Teammate): void {
    const deactivating = t.status === 'ACTIVE';
    this.confirmationService.confirm({
      message: deactivating
        ? `Deactivate ${t.name || t.email}? They'll lose access to the dashboard until reactivated.`
        : `Reactivate ${t.name || t.email}? They'll regain access to the dashboard.`,
      acceptLabel: deactivating ? 'Deactivate' : 'Activate',
      rejectLabel: 'Cancel',
      accept: () => {
        this.teamsService.updateStatus(t.id, deactivating ? 'DEACTIVATED' : 'ACTIVE').subscribe({
          next: () => this.loadTeammates(),
          error: (err) => this.showError(err, 'Unable to update status')
        });
      }
    });
  }

  requestRemove(t: Teammate): void {
    this.confirmationService.confirm({
      message: t.verified
        ? `Remove ${t.name || t.email} from the team? They'll lose access immediately.`
        : `Cancel the invite to ${t.email}? The link they were sent will stop working.`,
      acceptLabel: t.verified ? 'Remove' : 'Cancel invite',
      rejectLabel: 'Keep',
      accept: () => {
        this.teamsService.removeTeammate(t.id).subscribe({
          next: () => {
            if (this.teammates.length === 1 && this.first > 0) {
              this.first = Math.max(0, this.first - this.pageSize);
            }
            this.loadTeammates();
          },
          error: (err) => this.showError(err, 'Unable to remove teammate')
        });
      }
    });
  }

  onInvited(): void {
    this.showInviteModal = false;
    this.first = 0;
    this.loadTeammates();
  }

  onRoleChanged(): void {
    this.changingRole = null;
    this.loadTeammates();
  }

  // pending invites render as their own status — a teammate can't be
  // deactivated before they've accepted anyway
  statusLabel(t: Teammate): string {
    if (!t.verified) return 'Pending invite';
    return t.status === 'ACTIVE' ? 'Active' : 'Deactivated';
  }

  statusSeverity(t: Teammate): 'success' | 'danger' | 'warn' {
    if (!t.verified) return 'warn';
    return t.status === 'ACTIVE' ? 'success' : 'danger';
  }

  roleLabel = roleLabel;

  private showError(err: unknown, fallback: string): void {
    this.messageService.add({
      severity: 'error',
      summary: fallback,
      detail: (err as { error?: { message?: string } })?.error?.message || 'Something went wrong. Please try again.'
    });
  }
}

import { Component, Input, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { ButtonModule } from 'primeng/button';
import { MessageService } from 'primeng/api';
import { TeamsService } from '../../../../core/services/teams.service';
import { TEAM_ROLES, TeamRole, Teammate } from '../../../../core/models/team.model';

@Component({
  selector: 'app-change-role-modal',
  imports: [CommonModule, FormsModule, DialogModule, SelectModule, ButtonModule],
  template: `
    <p-dialog [visible]="true" (onHide)="close.emit()" [modal]="true" [closable]="false"
              [style]="{ width: '400px' }" [draggable]="false" [resizable]="false">
      <div class="p-2">
        <h2 class="text-base font-bold mt-0 mb-1">Change role</h2>
        <p class="text-xs text-ink-2 mt-0 mb-5">Update what {{ teammate.name || teammate.email }} can do on the dashboard.</p>
        <div class="mb-2">
          <label class="field-label">Role</label>
          <p-select [options]="roleOptions" [(ngModel)]="selectedRole" optionLabel="label" optionValue="value"
                    styleClass="w-full" />
        </div>
        <p class="text-xs text-ink-3 mt-0 mb-5" *ngIf="selectedRoleHint">{{ selectedRoleHint }}</p>
        <div class="flex justify-end gap-3">
          <p-button label="Cancel" [outlined]="true" (onClick)="close.emit()" />
          <p-button label="Save" [disabled]="!selectedRole || selectedRole === teammate.role" [loading]="loading" (onClick)="submit()" />
        </div>
      </div>
    </p-dialog>
  `
})
export class ChangeRoleModalComponent {
  @Input({ required: true }) teammate!: Teammate;
  @Output() close = new EventEmitter<void>();
  @Output() changed = new EventEmitter<void>();

  private teamsService = inject(TeamsService);
  private messageService = inject(MessageService);

  readonly roleOptions = TEAM_ROLES;
  selectedRole: TeamRole | '' = '';
  loading = false;

  ngOnInit(): void {
    this.selectedRole = this.teammate.role;
  }

  get selectedRoleHint(): string {
    const role = this.roleOptions.find(r => r.value === this.selectedRole);
    return role?.hint ?? '';
  }

  submit(): void {
    if (!this.selectedRole) return;
    this.loading = true;
    this.teamsService.updateRole(this.teammate.id, this.selectedRole).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: 'Role updated' });
        this.changed.emit();
      },
      error: (err) => {
        this.loading = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Unable to update role',
          detail: err?.error?.message || 'Something went wrong. Please try again.'
        });
      }
    });
  }
}

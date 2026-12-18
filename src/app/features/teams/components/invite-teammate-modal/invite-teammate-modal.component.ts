import { Component, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { ButtonModule } from 'primeng/button';
import { MessageService } from 'primeng/api';
import { TeamsService } from '../../../../core/services/teams.service';
import { TEAM_ROLES } from '../../../../core/models/team.model';

@Component({
  selector: 'app-invite-teammate-modal',
  imports: [CommonModule, ReactiveFormsModule, DialogModule, InputTextModule, SelectModule, ButtonModule],
  template: `
    <p-dialog [visible]="true" (onHide)="close.emit()" [modal]="true" [closable]="false"
              [style]="{ width: '420px' }" [draggable]="false" [resizable]="false">
      <div class="p-2">
        <h2 class="text-base font-bold mt-0 mb-1">Invite teammate</h2>
        <p class="text-xs text-ink-2 mt-0 mb-5">They'll get an email with a link to set their password. The link expires in 48 hours.</p>
        <form [formGroup]="form" (ngSubmit)="submit()">
          <div class="mb-4">
            <label class="field-label">Full name</label>
            <input pInputText type="text" placeholder="e.g. Ada Obi" formControlName="fullName" class="w-full" />
            <small class="text-danger" *ngIf="isInvalid('fullName')">Name is required</small>
          </div>
          <div class="mb-4">
            <label class="field-label">Email</label>
            <input pInputText type="email" placeholder="name@company.com" formControlName="email" class="w-full" />
            <small class="text-danger" *ngIf="isInvalid('email')">Enter a valid email address</small>
          </div>
          <div class="mb-2">
            <label class="field-label">Role</label>
            <p-select [options]="roleOptions" formControlName="role" optionLabel="label" optionValue="value"
                      placeholder="Select a role" styleClass="w-full" />
          </div>
          <p class="text-xs text-ink-3 mt-0 mb-5" *ngIf="selectedRoleHint">{{ selectedRoleHint }}</p>
          <div class="flex justify-end gap-3">
            <p-button label="Cancel" [outlined]="true" (onClick)="close.emit()" />
            <p-button label="Send invite" type="submit" [disabled]="form.invalid" [loading]="loading" />
          </div>
        </form>
      </div>
    </p-dialog>
  `
})
export class InviteTeammateModalComponent {
  @Output() close = new EventEmitter<void>();
  @Output() invited = new EventEmitter<void>();

  private fb = inject(FormBuilder);
  private teamsService = inject(TeamsService);
  private messageService = inject(MessageService);

  readonly roleOptions = TEAM_ROLES;
  loading = false;

  form: FormGroup = this.fb.group({
    fullName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    role: ['OPERATIONS', Validators.required],
  });

  get selectedRoleHint(): string {
    const role = this.roleOptions.find(r => r.value === this.form.get('role')?.value);
    return role?.hint ?? '';
  }

  isInvalid(field: string): boolean {
    const control = this.form.get(field);
    return !!(control && control.invalid && control.touched);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading = true;
    const { fullName, email, role } = this.form.value;
    this.teamsService.inviteTeammate({ fullName, email, role }).subscribe({
      next: () => {
        this.messageService.add({
          severity: 'success',
          summary: 'Invite sent',
          detail: `${email} was invited to join the team.`
        });
        this.invited.emit();
      },
      error: (err) => {
        this.loading = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Unable to send invite',
          detail: err?.error?.message || 'Something went wrong. Please try again.'
        });
      }
    });
  }
}

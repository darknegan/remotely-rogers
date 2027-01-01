import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { InquiryRequest } from '../models/inquiry.models';

@Injectable({ providedIn: 'root' })
export class InquiryApiService {
  private readonly http = inject(HttpClient);

  /** Completes only after the booking Worker has handed the email over for delivery. */
  send(request: InquiryRequest): Observable<{ sent: true }> {
    return this.http.post<{ sent: true }>(`${environment.apiBaseUrl}/api/inquiry`, request);
  }
}

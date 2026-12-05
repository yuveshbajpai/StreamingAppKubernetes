# StreamingApp -- Container Orchestration and Scaling on Azure

## Project Overview

StreamingApp is a microservices-based video streaming application built
with the MERN stack. It provides user authentication, video browsing and
streaming, administrative video uploads, and real-time chat.

For this project, I containerized the application and deployed it to
**Azure Kubernetes Service (AKS)**. I used **Azure Container Registry
(ACR)** to store the Docker images, **Helm** to manage Kubernetes
deployments, and **Azure Blob Storage** for video and thumbnail files.

The work focuses on containerization, Kubernetes orchestration, service
communication, secure access to Azure Storage, scaling, rolling updates,
and rollback.

## Application Services

The application is split into the following services:

  ------------------------------------------------------------------------
  Service          Technology                        Port Responsibility
  ---------------- ---------------- --------------------- ----------------
  Frontend         React, Nginx                        80 User interface
                                                          served through
                                                          Nginx

  Auth Service     Node.js, Express                  3001 Registration,
                                                          login, and
                                                          JWT-based
                                                          authentication

  Streaming        Node.js, Express                  3002 Video catalogue,
  Service                                                 video streaming,
                                                          and thumbnails

  Admin Service    Node.js, Express                  3003 Video
                                                          administration
                                                          and upload
                                                          support

  Chat Service     Node.js,                          3004 Real-time chat
                   Express,                               and chat APIs
                   Socket.IO                              

  Database         MongoDB                          27017 Application data
                                                          persistence
  ------------------------------------------------------------------------

## Technology Stack

-   **Application:** React, Node.js, Express, MongoDB, Socket.IO
-   **Containers:** Docker, Docker Desktop
-   **Container registry:** Azure Container Registry (ACR)
-   **Orchestration:** Azure Kubernetes Service (AKS), Kubernetes
-   **Package and release management:** Helm
-   **Application routing:** Kubernetes Gateway API with Azure
    Application Routing and Istio integration
-   **Object storage:** Azure Blob Storage
-   **Identity and access:** Microsoft Entra Workload Identity and
    Managed Identity
-   **Development tools:** Visual Studio Code, Git, GitHub, Azure CLI,
    kubectl

## Azure Resources

The project uses the following Azure resources:

  Resource               Name / Configuration
  ---------------------- ---------------------------
  Resource Group         `rg-streamingapp-dev`
  Azure Region           `centralindia`
  Container Registry     `streamingappacr2026`
  Kubernetes Cluster     `aks-streamingapp-dev`
  Storage Account        `streamingappstorage2026`
  Blob Containers        `videos`, `thumbnails`
  Kubernetes Namespace   `streamingapp`
  Managed Identity       `streamingapp-identity`

Resource names are included to document the environment used during
implementation. If you recreate the project in another subscription,
update the names and configuration to match your environment.

## Repository Structure

The repository contains the application source code, Dockerfiles,
Kubernetes configuration, and Helm chart. The main project areas are:

``` text
StreamingAppKubernetes/
├── adminService/
├── authService/
├── chatService/
├── streamingService/
├── frontend/
├── k8s/
│   ├── backend/
│   ├── config/
│   └── gateway/
└── streamingapp/
    ├── Chart.yaml
    ├── values.yaml
    └── templates/
```

The exact location of application source folders may vary slightly
depending on the repository version and the local working directory.

## Containerization

I created Docker images for the frontend and backend microservices. The
frontend uses a multi-stage Docker build: the React application is built
in a Node.js stage and the resulting static files are served by Nginx.

The backend services are packaged as separate images so they can be
deployed and scaled independently.

The images are stored in Azure Container Registry. The image names used
by the project include:

-   `streaming-frontend`
-   `streaming-auth`
-   `streaming-stream`
-   `streaming-admin`
-   `streaming-chat`

Example commands:

``` powershell
az acr login --name streamingappacr2026

docker build -t streamingappacr2026.azurecr.io/streaming-auth:1.0.0 .
docker push streamingappacr2026.azurecr.io/streaming-auth:1.0.0
```

Run Docker build commands from the appropriate application directory and
use the correct Dockerfile and build context for each service.

## Kubernetes Deployment

The application is deployed to AKS in the `streamingapp` namespace.

Kubernetes resources are used for the following purposes:

-   **Deployments:** Run the frontend and backend application services.
-   **Services:** Provide stable internal network endpoints for the
    application components.
-   **ConfigMaps:** Store non-sensitive application configuration.
-   **Secrets:** Store sensitive values such as database connection
    information and JWT configuration.
-   **StatefulSet and PersistentVolumeClaim:** Run MongoDB with
    persistent storage.
-   **Readiness and liveness probes:** Help Kubernetes determine whether
    containers are ready and healthy.
-   **Resource requests and limits:** Define CPU and memory requirements
    for workloads.

The application services communicate with MongoDB through its Kubernetes
Service. The database is not exposed through the public application
Gateway.

Useful commands:

``` powershell
kubectl get pods -n streamingapp
kubectl get services -n streamingapp
kubectl get deployments -n streamingapp
kubectl get pvc -n streamingapp
kubectl describe pods -n streamingapp
```

## Application Routing

The project uses the Kubernetes Gateway API with the AKS Application
Routing Istio integration. An HTTPRoute directs incoming requests to the
appropriate Kubernetes Service based on the URL path.

  Request path       Destination
  ------------------ -------------------
  `/`                Frontend
  `/api`             Auth Service
  `/api/streaming`   Streaming Service
  `/api/admin`       Admin Service
  `/api/chat`        Chat Service
  `/socket.io`       Chat Service

The Gateway provides the external entry point for application traffic.
The HTTPRoute sends requests to the corresponding internal service.

This implementation uses Gateway API resources rather than a traditional
Kubernetes Ingress resource.

## Azure Blob Storage Integration

Azure Blob Storage is used to store video and thumbnail files. The
application uses two containers:

-   `videos` -- stores video content.
-   `thumbnails` -- stores video thumbnail images.

The Streaming Service reads video and thumbnail content from Blob
Storage. The Admin Service supports uploads and generates time-limited
Shared Access Signatures (SAS) using a user delegation key.

## Secure Access with Workload Identity

The Streaming Service and Admin Service access Azure Blob Storage using
Microsoft Entra Workload Identity.

The AKS cluster has an OIDC issuer enabled. Kubernetes ServiceAccounts
are associated with a Microsoft Entra Managed Identity through federated
identity credentials. The identity is granted the required Blob Storage
data permissions.

This avoids placing a storage account key directly in the application
configuration.

## Helm Deployment and Release Management

I created a Helm chart named `streamingapp` to manage the Kubernetes
application resources.

The chart contains configurable values for:

-   Container image names and tags
-   Replica counts
-   Container ports
-   Resource requests and limits
-   Application configuration
-   Workload Identity ServiceAccounts
-   Gateway and HTTPRoute resources
-   Horizontal Pod Autoscaler settings

Useful Helm commands:

``` powershell
helm lint .\streamingapp

helm template streamingapp .\streamingapp -n streamingapp

helm upgrade --install streamingapp .\streamingapp `
  -n streamingapp `
  --server-side=true `
  --force-conflicts `
  --wait `
  --timeout 5m

helm list -n streamingapp
helm history streamingapp -n streamingapp
```

The ownership and server-side options were needed in this environment
because some Kubernetes resources had already been created before Helm
took over their management. Review the impact of these options before
using them in another cluster.

## Scaling

A Horizontal Pod Autoscaler (HPA) was configured for the Streaming
Service.

The HPA uses CPU utilization as its scaling metric and is configured
with:

-   Minimum replicas: 1
-   Maximum replicas: 3
-   Target CPU utilization: 70%

Check the autoscaler:

``` powershell
kubectl get hpa -n streamingapp
kubectl describe hpa streamingservice-hpa -n streamingapp
```

The HPA adjusts the number of Streaming Service pods based on observed
CPU utilization, subject to the configured minimum and maximum replica
counts.

## Rolling Updates and Rollback

I used Helm upgrades to deploy an updated Streaming Service image.
Kubernetes performed the Deployment rolling update according to its
rolling update strategy.

Check rollout status:

``` powershell
kubectl rollout status deployment/streamingservice -n streamingapp
kubectl describe deployment streamingservice -n streamingapp
```

Helm release history can be reviewed before choosing a revision to
restore:

``` powershell
helm history streamingapp -n streamingapp
```

A rollback to a previous Helm revision was performed during the project:

``` powershell
helm rollback streamingapp 5 -n streamingapp `
  --server-side=true `
  --force-conflicts `
  --wait `
  --timeout 5m
```

The revision number `5` is specific to the release history from this
project run. Check `helm history` and select the appropriate revision
before running a rollback in another environment.

## Configuration and Secrets

Application configuration is managed through Kubernetes ConfigMaps and
Secrets. Sensitive values such as the JWT secret and MongoDB connection
details should not be committed to source control.

Before deploying the project in another environment:

1.  Create or update the required Kubernetes Secrets.
2.  Confirm the MongoDB connection string and credentials.
3.  Confirm the JWT secret is set.
4.  Update the Azure Storage account and container settings.
5.  Verify the Managed Identity permissions and federated credentials.
6.  Confirm the frontend and backend allowed-origin settings match the
    deployed application URL.

Do not publish real credentials, tokens, connection strings, or secret
values in this repository.

## Verification

The following checks are useful after deployment:

``` powershell
kubectl get all -n streamingapp
kubectl get gateway -n streamingapp
kubectl get httproute -n streamingapp
kubectl get hpa -n streamingapp
kubectl get pvc -n streamingapp
helm status streamingapp -n streamingapp
```

To check application access, open the external IP address assigned to
the Gateway in a browser. The address can be retrieved with:

``` powershell
kubectl get gateway streamingapp-gateway -n streamingapp
```

The application endpoints should be tested through the Gateway,
including authentication, video catalogue and streaming, administrative
upload, and chat functionality.

## Project Work Completed

The implementation covered the following work:

-   Set up the application repository and local development environment.
-   Containerized the frontend and backend microservices.
-   Built and pushed application images to Azure Container Registry.
-   Created and configured an AKS cluster.
-   Deployed MongoDB with persistent storage.
-   Deployed the application services into a dedicated Kubernetes
    namespace.
-   Configured application routing using Gateway API and HTTPRoute.
-   Integrated Azure Blob Storage for video and thumbnail storage.
-   Configured Managed Identity and Workload Identity for storage
    access.
-   Created a Helm chart to manage application resources.
-   Configured CPU-based autoscaling for the Streaming Service.
-   Practiced image upgrades, rolling deployments, Helm history, and
    rollback.
-   Verified the deployed application and its service endpoints.

## Items to Extend

The following are possible future improvements and should be treated as
additional work unless they are separately configured and tested:

-   Add a Jenkins pipeline for automated build, test, image scanning,
    push, and deployment.
-   Add automated vulnerability scanning and static code analysis to
    CI/CD.
-   Configure Azure Monitor, Container Insights, and Log Analytics
    dashboards and alerts.
-   Add TLS with a managed certificate and a custom domain.
-   Add automated backups and a tested MongoDB recovery procedure.
-   Add resource and load testing to validate scaling behavior.
-   Add automated tests for the backend APIs and frontend workflows.

## Notes

This repository documents an Azure-based implementation of the
orchestration assignment. Azure services are used in place of the AWS
services in the original assignment brief:

  -----------------------------------------------------------------------
  Original AWS service                Azure implementation
  ----------------------------------- -----------------------------------
  Amazon ECR                          Azure Container Registry

  Amazon EKS                          Azure Kubernetes Service

  Amazon S3                           Azure Blob Storage

  IAM role for service account        Microsoft Entra Workload Identity

  CloudWatch                          Azure Monitor / Log Analytics
                                      (future extension unless
                                      configured)
  -----------------------------------------------------------------------

Jenkins automation and Azure Monitor integration are not presented as
completed features unless they have been independently configured and
verified.

## Author

Developed as a hands-on cloud-native DevOps project to practice Docker,
Kubernetes, Helm, Azure infrastructure, workload identity, application
routing, scaling, and release management.
